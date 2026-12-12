import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import type { Prisma } from "../src/generated/prisma/client.js";
import type { Role } from "../src/generated/prisma/enums.js";
import { signAccessToken } from "../src/utils/jwt.js";

const now = new Date("2098-01-01T00:00:00.000Z");
const upcoming = new Date("2098-01-02T00:00:00.000Z");
const listPath = "/api/events";
const searchPath = "/api/events/search";
const fixtureIds = new Set<string>();
let verified = false;

beforeAll(async () => {
  const [database] = await prisma.$queryRaw<{ name: string }[]>`
    SELECT current_database() AS name
  `;
  if (database?.name !== "event_ticket_booking_test") {
    throw new Error("Event management fixtures require the dedicated test database");
  }
  verified = true;
});

beforeEach(() => vi.setSystemTime(now));

afterEach(async () => {
  vi.useRealTimers();
  if (!verified || !fixtureIds.size) return;

  const where = { id: { in: [...fixtureIds] } };
  await prisma.event.deleteMany({ where });
  expect(await prisma.event.count({ where })).toBe(0);
  fixtureIds.clear();
});

afterAll(() => prisma.$disconnect());

async function seedEvent(overrides: Partial<Prisma.EventCreateInput> = {}) {
  const event = await prisma.event.create({
    data: {
      eventCode: "MANAGEMENT-" + randomUUID().toUpperCase(),
      name: "Craft Conference",
      venue: "Town Hall",
      category: "Technology",
      dateTime: upcoming,
      price: "25.50",
      availableSeats: 12,
      ...overrides,
    },
  });
  fixtureIds.add(event.id);
  return event;
}

function authorized(method: "get" | "put" | "delete", path: string, role: Role = "ADMIN") {
  const token = signAccessToken({ id: randomUUID(), role });
  return request(app)[method](path).set("Authorization", "Bearer " + token);
}

function updateBody() {
  return {
    eventCode: "MANAGEMENT-" + randomUUID().toUpperCase(),
    name: "Updated conference",
    venue: "Updated hall",
    category: "Music",
    dateTime: "2098-01-03T16:00:00+05:30",
    price: "125.50",
    availableSeats: 0,
  };
}

it("require authentication for event updates", async () => {
  const response = await request(app).put(listPath + "/" + randomUUID()).send(updateBody());

  expect(response.status).toBe(401);
});

it("require ADMIN for event updates", async () => {
  const response = await authorized("put", listPath + "/" + randomUUID(), "USER").send(updateBody());

  expect(response.status).toBe(403);
});

it("update and persist the full event as ADMIN", async () => {
  const event = await seedEvent();
  const details = updateBody();
  const response = await authorized("put", listPath + "/" + event.id)
    .send({ ...details, eventCode: " " + details.eventCode.toLowerCase() + " " });
  const stored = await prisma.event.findUnique({ where: { id: event.id } });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    ...details,
    id: event.id,
    dateTime: "2098-01-03T10:30:00.000Z",
    createdAt: event.createdAt.toISOString(),
    updatedAt: expect.any(String),
  });
  expect(stored).toMatchObject({
    ...details, id: event.id, dateTime: new Date(details.dateTime), price: stored?.price,
  });
  expect(stored?.price.toFixed(2)).toBe(details.price);
});

it("reject invalid event IDs on update", async () => {
  for (const id of ["not-a-uuid", "%ZZ"]) {
    const response = await authorized("put", listPath + "/" + id).send(updateBody());

    expect(response.status, id).toBe(400);
  }
});

it("return 404 when the event to update does not exist", async () => {
  const response = await authorized("put", listPath + "/" + randomUUID()).send(updateBody());

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: "Event not found." });
});

it("return 409 for a normalized code belonging to another event", async () => {
  const event = await seedEvent();
  const other = await seedEvent();

  const response = await authorized("put", listPath + "/" + event.id)
    .send({ ...updateBody(), eventCode: " " + other.eventCode.toLowerCase() + " " });

  expect(response.status).toBe(409);
  expect(response.body).toEqual({ error: "Event code is already registered." });
  expect(await prisma.event.findUnique({ where: { id: event.id } })).toMatchObject({
    eventCode: event.eventCode, name: event.name,
  });
});

it("allow an update to retain the same normalized event code", async () => {
  const event = await seedEvent();

  const response = await authorized("put", listPath + "/" + event.id)
    .send({ ...updateBody(), eventCode: " " + event.eventCode.toLowerCase() + " " });

  expect(response.status).toBe(200);
  expect(response.body.eventCode).toBe(event.eventCode);
});

it("require all editable fields when replacing an event", async () => {
  const event = await seedEvent();
  const body = updateBody();

  for (const key of Object.keys(body) as (keyof typeof body)[]) {
    const { [key]: _omitted, ...incomplete } = body;
    const response = await authorized("put", listPath + "/" + event.id).send(incomplete);

    expect(response.status, key).toBe(400);
  }
  expect(await prisma.event.findUnique({ where: { id: event.id } })).toEqual(event);
});

it("preserve event validation and reject system-managed update fields", async () => {
  const event = await seedEvent();
  const invalid = [
    { id: randomUUID() }, { createdAt: now.toISOString() }, { updatedAt: now.toISOString() },
    { price: "-0.01" }, { price: "1.001" }, { price: "10000000000" },
    { availableSeats: -1 }, { availableSeats: 1.5 }, { dateTime: "invalid" },
    { dateTime: now.toISOString() }, { dateTime: new Date(now.getTime() - 1).toISOString() },
  ];

  for (const fields of invalid) {
    const response = await authorized("put", listPath + "/" + event.id)
      .send({ ...updateBody(), ...fields });

    expect(response.status, JSON.stringify(fields)).toBe(400);
  }
  expect(await prisma.event.findUnique({ where: { id: event.id } })).toEqual(event);
});

it("require authentication for event deletion", async () => {
  const response = await request(app).delete(listPath + "/" + randomUUID());

  expect(response.status).toBe(401);
});

it("require ADMIN for event deletion", async () => {
  const response = await authorized("delete", listPath + "/" + randomUUID(), "USER");

  expect(response.status).toBe(403);
});

it("delete an existing event as ADMIN and return an empty 204", async () => {
  const event = await seedEvent({ name: "Delete " + randomUUID() });
  const searchBefore = await authorized("get", searchPath, "USER").query({ name: event.name });

  const response = await authorized("delete", listPath + "/" + event.id);
  const listing = await authorized("get", listPath, "USER");
  const search = await authorized("get", searchPath, "USER").query({ name: event.name });

  expect(searchBefore.body).toContainEqual(expect.objectContaining({ id: event.id }));
  expect(response.status).toBe(204);
  expect(response.text).toBe("");
  expect(await prisma.event.findUnique({ where: { id: event.id } })).toBeNull();
  expect(listing.status).toBe(200);
  expect(listing.body).not.toContainEqual(expect.objectContaining({ id: event.id }));
  expect(search.status).toBe(200);
  expect(search.body).toEqual([]);
});

it("reject invalid event IDs on deletion", async () => {
  const response = await authorized("delete", listPath + "/not-a-uuid");

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: "Invalid event ID." });
});

it("return 404 for nonexistent and already deleted events", async () => {
  const event = await seedEvent();
  const path = listPath + "/" + event.id;
  const first = await authorized("delete", path);

  const repeated = await authorized("delete", path);
  const missing = await authorized("delete", listPath + "/" + randomUUID());

  expect(first.status).toBe(204);
  expect(repeated.status).toBe(404);
  expect(missing.status).toBe(404);
  expect(repeated.body).toEqual({ error: "Event not found." });
});

it("report one successful delete under concurrent requests", async () => {
  const event = await seedEvent();
  const path = listPath + "/" + event.id;

  const responses = await Promise.all([authorized("delete", path), authorized("delete", path)]);

  expect(responses.map(({ status }) => status).sort()).toEqual([204, 404]);
  expect(await prisma.event.findUnique({ where: { id: event.id } })).toBeNull();
});
