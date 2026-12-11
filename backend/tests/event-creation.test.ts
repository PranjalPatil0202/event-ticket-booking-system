import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import type { Role } from "../src/generated/prisma/enums.js";
import { signAccessToken } from "../src/utils/jwt.js";

const eventsPath = "/api/events";
const currentTime = new Date("2035-01-01T12:00:00.000Z");
const fixtureCodes = new Set<string>();
let testDatabaseVerified = false;

beforeAll(async () => {
  const [database] = await prisma.$queryRaw<{ name: string }[]>`
    SELECT current_database() AS name
  `;
  if (database?.name !== "event_ticket_booking_test") {
    throw new Error("Event fixtures require the dedicated test database");
  }
  testDatabaseVerified = true;
});

beforeEach(() => {
  vi.setSystemTime(currentTime);
});

afterEach(async () => {
  vi.useRealTimers();
  if (!testDatabaseVerified || fixtureCodes.size === 0) return;

  const where = { eventCode: { in: [...fixtureCodes] } };
  await prisma.event.deleteMany({ where });
  expect(await prisma.event.count({ where })).toBe(0);
  fixtureCodes.clear();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function eventDetails() {
  const eventCode = "EVT-" + randomUUID().toUpperCase();
  fixtureCodes.add(eventCode);

  return {
    eventCode,
    name: "Craft Conference",
    venue: "Auditorium",
    category: "Technology",
    dateTime: "2035-01-02T16:30:00+05:30",
    price: "1250.50",
    availableSeats: 120,
  };
}

it("requires authentication to create an event", async () => {
  const details = eventDetails();

  const response = await request(app).post(eventsPath).send(details);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Authentication required." });
});

function postEvent(details: object, role: Role = "ADMIN") {
  const token = signAccessToken({ id: randomUUID(), role });
  return request(app).post(eventsPath).set("Authorization", "Bearer " + token).send(details);
}

it("forbids a USER from creating an event", async () => {
  const details = eventDetails();

  const response = await postEvent(details, "USER");

  expect(response.status).toBe(403);
  expect(response.body).toEqual({ error: "Forbidden." });
});

it("rejects a creation request missing any required event field", async () => {
  const fields = ["eventCode", "name", "venue", "category", "dateTime", "price", "availableSeats"] as const;

  for (const field of fields) {
    const { [field]: _missing, ...details } = eventDetails();

    const response = await postEvent(details);

    expect(response.status, field).toBe(400);
  }
});

it("rejects empty or whitespace-only required event text", async () => {
  for (const field of ["eventCode", "name", "venue", "category"] as const) {
    for (const value of ["", "   "]) {
      const details = { ...eventDetails(), [field]: value };

      const response = await postEvent(details);

      expect(response.status, field).toBe(400);
    }
  }
});

it("rejects invalid event date-time strings", async () => {
  for (const dateTime of ["not-a-date", "2035-02-30T10:00:00Z", "2035-01-02T10:00:00"]) {
    const response = await postEvent({ ...eventDetails(), dateTime });

    expect(response.status).toBe(400);
  }
});

it("rejects negative and non-decimal prices", async () => {
  for (const price of ["-0.01", "NaN", "1e2"]) {
    const response = await postEvent({ ...eventDetails(), price });

    expect(response.status, String(price)).toBe(400);
  }
});

it("rejects prices with more than two fractional digits", async () => {
  for (const price of ["0.001", "10.120"]) {
    const response = await postEvent({ ...eventDetails(), price });

    expect(response.status, String(price)).toBe(400);
  }
});

it("rejects prices outside the supported precision", async () => {
  for (const price of ["10000000000.00"]) {
    const response = await postEvent({ ...eventDetails(), price });

    expect(response.status, String(price)).toBe(400);
  }
});

it("rejects negative available seats", async () => {
  const response = await postEvent({ ...eventDetails(), availableSeats: -1 });

  expect(response.status).toBe(400);
});

it("rejects fractional and out-of-range available seats", async () => {
  for (const availableSeats of [1.5, 2_147_483_648]) {
    const response = await postEvent({ ...eventDetails(), availableSeats });

    expect(response.status, String(availableSeats)).toBe(400);
  }
});

it("rejects unexpected and system-managed creation fields", async () => {
  const unsupportedFields = [
    { id: randomUUID() },
    { createdAt: currentTime.toISOString() },
    { updatedAt: currentTime.toISOString() },
    { role: "ADMIN" },
  ];

  for (const extra of unsupportedFields) {
    const response = await postEvent({ ...eventDetails(), ...extra });

    expect(response.status, Object.keys(extra)[0]).toBe(400);
  }
});

it("creates a valid event as an ADMIN", async () => {
  const details = eventDetails();

  const response = await postEvent(details);

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    ...details,
    id: expect.any(String),
    dateTime: "2035-01-02T11:00:00.000Z",
    createdAt: expect.any(String),
    updatedAt: expect.any(String),
  });
});

it("persists the created event and exact monetary value in PostgreSQL", async () => {
  const details = eventDetails();

  const response = await postEvent(details);
  const stored = await prisma.event.findUnique({ where: { eventCode: details.eventCode } });

  expect(response.status).toBe(201);
  expect(stored).toMatchObject({
    id: response.body.id,
    eventCode: details.eventCode,
    name: details.name,
    venue: details.venue,
    category: details.category,
    dateTime: new Date(details.dateTime),
    availableSeats: details.availableSeats,
  });
  expect(stored?.price.toFixed(2)).toBe("1250.50");
});

it("rejects event creation at or before the current instant", async () => {
  for (const time of [currentTime.getTime(), currentTime.getTime() - 1]) {
    const response = await postEvent({ ...eventDetails(), dateTime: new Date(time).toISOString() });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Event start time must be in the future." });
  }
});

it("normalizes event codes before persisting them", async () => {
  const details = eventDetails();
  const lowercaseCode = details.eventCode.toLowerCase();
  fixtureCodes.add(lowercaseCode);

  const response = await postEvent({ ...details, eventCode: "  " + lowercaseCode + "  " });
  const stored = await prisma.event.findUnique({ where: { eventCode: details.eventCode } });

  expect(response.status).toBe(201);
  expect(response.body.eventCode).toBe(details.eventCode);
  expect(stored?.id).toBe(response.body.id);
});

it("rejects an event code that duplicates a normalized stored code", async () => {
  const details = eventDetails();
  const initial = await postEvent(details);
  expect(initial.status).toBe(201);

  const response = await postEvent({ ...details, eventCode: details.eventCode.toLowerCase() });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({ error: "Event code is already registered." });
});

it("persists one event when concurrent requests submit the same normalized code", async () => {
  const details = eventDetails();
  const duplicate = { ...details, eventCode: " " + details.eventCode.toLowerCase() + " " };

  const responses = await Promise.all([postEvent(details), postEvent(duplicate)]);

  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect(await prisma.event.count({ where: { eventCode: details.eventCode } })).toBe(1);
});

it("accepts a zero-price event and returns a fixed-scale price", async () => {
  const response = await postEvent({ ...eventDetails(), price: "0" });

  expect(response.status).toBe(201);
  expect(response.body.price).toBe("0.00");
});

it("accepts an event with zero available seats", async () => {
  const response = await postEvent({ ...eventDetails(), availableSeats: 0 });

  expect(response.status).toBe(201);
  expect(response.body.availableSeats).toBe(0);
});

it("enforces nonnegative price and inventory in PostgreSQL itself", async () => {
  const cases = [
    { invalid: { price: "-0.01" }, constraint: "Event_nonnegative_price" },
    { invalid: { availableSeats: -1 }, constraint: "Event_nonnegative_available_seats" },
  ];

  for (const { invalid, constraint } of cases) {
    const details = eventDetails();

    await expect(prisma.event.create({
      data: { ...details, dateTime: new Date(details.dateTime), ...invalid },
    })).rejects.toThrow(constraint);
  }
});

it("rejects malformed JSON without exposing parser internals", async () => {
  const token = signAccessToken({ id: randomUUID(), role: "ADMIN" });

  const response = await request(app)
    .post(eventsPath)
    .set("Authorization", "Bearer " + token)
    .set("Content-Type", "application/json")
    .send("{");

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: "Request body must be valid JSON." });
});
