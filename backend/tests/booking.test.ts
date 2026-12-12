import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import type { Prisma } from "../src/generated/prisma/client.js";
import type { Role } from "../src/generated/prisma/enums.js";
import { signAccessToken } from "../src/utils/jwt.js";

const now = new Date("2080-01-01T00:00:00.000Z");
const users = new Set<string>();
const events = new Set<string>();
let verified = false;

beforeAll(async () => {
  const [database] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (database?.name !== "event_ticket_booking_test") throw new Error("Expected isolated test database");
  verified = true;
});
beforeEach(() => vi.setSystemTime(now));

afterEach(async () => {
  vi.useRealTimers();
  if (!verified) return;

  const eventIds = { in: [...events] };
  await prisma.booking.deleteMany({ where: { eventId: eventIds, userId: { in: [...users] } } });
  await prisma.event.deleteMany({ where: { id: eventIds } });
  await prisma.user.deleteMany({ where: { id: { in: [...users] } } });
  events.clear();
  users.clear();
});
afterAll(() => prisma.$disconnect());

async function seedUser(role: Role = "USER") {
  if (!verified) throw new Error("Database was not verified");
  const id = randomUUID();
  users.add(id);
  return prisma.user.create({ data: {
    id, email: "book-api-" + id + "@example.com", name: "Booking API Fixture", passwordHash: "unused", role,
  } });
}

async function seedEvent(overrides: Partial<Prisma.EventCreateInput> = {}) {
  if (!verified) throw new Error("Database was not verified");
  const id = randomUUID();
  events.add(id);
  return prisma.event.create({ data: {
    id, eventCode: "BOOK-API-" + id, name: "Concert", venue: "Hall", category: "Music",
    dateTime: new Date("2080-01-02T00:00:00Z"), price: "25.50", availableSeats: 3, ...overrides,
  } });
}

function bookPath(id: string) {
  return "/api/events/" + id + "/book";
}

function authenticated(user: { id: string; role: Role }) {
  return "Bearer " + signAccessToken(user);
}

async function expectInventory(eventId: string, seats: number, bookings: number) {
  expect(await prisma.event.findUnique({ where: { id: eventId } })).toMatchObject({ availableSeats: seats });
  expect(await prisma.booking.count({ where: { eventId } })).toBe(bookings);
}

it("requires valid JWT authentication before booking", async () => {
  const event = await seedEvent();
  const missing = await request(app).post(bookPath(event.id)).send({ tickets: 2 });
  const invalid = await request(app).post(bookPath(event.id)).set("Authorization", "Bearer bad").send({ tickets: 2 });
  expect(missing.status).toBe(401);
  expect(invalid.status).toBe(401);
  await expectInventory(event.id, 3, 0);
});

it("rejects invalid IDs, quantities and unexpected fields without writing", async () => {
  const user = await seedUser();
  const event = await seedEvent();
  const invalidId = await request(app).post(bookPath("invalid"))
    .set("Authorization", authenticated(user)).send({ tickets: 1 });
  expect(invalidId.status).toBe(400);

  for (const body of [{}, { tickets: 0 }, { tickets: -1 }, { tickets: 1.5 },
    { tickets: "2" }, { tickets: 2_147_483_648 }, { tickets: 1, userId: randomUUID() }]) {
    const response = await request(app).post(bookPath(event.id))
      .set("Authorization", authenticated(user)).send(body);
    expect(response.status, JSON.stringify(body)).toBe(400);
  }
  await expectInventory(event.id, 3, 0);
});

it("returns a booking-specific 404 for a nonexistent event", async () => {
  const user = await seedUser();
  const response = await request(app).post(bookPath(randomUUID()))
    .set("Authorization", authenticated(user)).send({ tickets: 1 });
  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: "Event not found." });
  expect(await prisma.booking.count({ where: { userId: user.id } })).toBe(0);
});

it("rejects events at or before their start boundary without writing", async () => {
  const user = await seedUser();
  for (const dateTime of [now, new Date(now.getTime() - 1)]) {
    const event = await seedEvent({ dateTime });
    const response = await request(app).post(bookPath(event.id))
      .set("Authorization", authenticated(user)).send({ tickets: 1 });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "Event has already started." });
    await expectInventory(event.id, 3, 0);
  }
});

it("rejects quantities above remaining inventory without writing", async () => {
  const user = await seedUser();
  const event = await seedEvent();
  const response = await request(app).post(bookPath(event.id))
    .set("Authorization", authenticated(user)).send({ tickets: 4 });
  expect(response.status).toBe(409);
  expect(response.body).toEqual({ error: "Not enough seats available." });
  await expectInventory(event.id, 3, 0);
});

it.each(["USER", "ADMIN"] as const)("books and persists seats for an authenticated %s", async (role) => {
  const user = await seedUser(role);
  const event = await seedEvent();
  const response = await request(app).post(bookPath(event.id))
    .set("Authorization", authenticated(user)).send({ tickets: 2 });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(String), userId: user.id, eventId: event.id, ticketQuantity: 2,
    status: "CONFIRMED", totalPrice: "51.00", bookedAt: expect.any(String),
  });
  const saved = await prisma.booking.findUnique({ where: { id: response.body.id } });
  expect(saved).toMatchObject({ userId: user.id, eventId: event.id, ticketQuantity: 2, status: "CONFIRMED" });
  expect(saved?.totalPrice.toFixed(2)).toBe("51.00");
  expect(saved?.bookedAt.toISOString()).toBe(response.body.bookedAt);
  await expectInventory(event.id, 1, 1);
});

it("books all remaining seats and retains cents at maximum storage limits", async () => {
  const user = await seedUser();
  const event = await seedEvent({ price: "9999999999.99", availableSeats: 2_147_483_647 });
  const response = await request(app).post(bookPath(event.id))
    .set("Authorization", authenticated(user)).send({ tickets: 2_147_483_647 });

  expect(response.status).toBe(201);
  expect(response.body.totalPrice).toBe("21474836469978525163.53");
  const saved = await prisma.booking.findUnique({ where: { id: response.body.id } });
  expect(saved?.totalPrice.toFixed(2)).toBe("21474836469978525163.53");
  await expectInventory(event.id, 0, 1);
});

it("rolls back seat deduction when the booking insert fails", async () => {
  const event = await seedEvent();
  const response = await request(app).post(bookPath(event.id))
    .set("Authorization", authenticated({ id: randomUUID(), role: "USER" })).send({ tickets: 1 });

  expect(response.status).toBe(500);
  expect(response.body).toEqual({ error: "Internal server error." });
  await expectInventory(event.id, 3, 0);
});

async function seedHistory(eventId: string, userId: string) {
  return prisma.booking.create({ data: {
    eventId, userId, ticketQuantity: 1, totalPrice: "25.50", status: "CANCELLED",
  } });
}

function putBody(event: {
  eventCode: string; name: string; venue: string; category: string;
  dateTime: Date; price: { toFixed(places: number): string }; availableSeats: number;
}) {
  return {
    eventCode: event.eventCode, name: event.name, venue: event.venue, category: event.category,
    dateTime: event.dateTime.toISOString(), price: event.price.toFixed(2), availableSeats: event.availableSeats,
  };
}

it("returns 409 when an admin tries to delete an event with booking history", async () => {
  const admin = await seedUser("ADMIN");
  const event = await seedEvent();
  await seedHistory(event.id, admin.id);

  const response = await request(app).delete("/api/events/" + event.id)
    .set("Authorization", authenticated(admin));

  expect(response.status).toBe(409);
  await expectInventory(event.id, 3, 1);
});

it("protects code, start, price and inventory from PUT after any booking", async () => {
  const admin = await seedUser("ADMIN");
  const event = await seedEvent({ eventCode: "BOOK-API-" + randomUUID().toUpperCase() });
  const history = await seedHistory(event.id, admin.id);
  const changes = [
    { eventCode: "DIFFERENT-" + randomUUID() },
    { dateTime: "2080-01-03T00:00:00Z" },
    { price: "50.00" },
    { availableSeats: 10 },
  ];
  for (const change of changes) {
    const response = await request(app).put("/api/events/" + event.id)
      .set("Authorization", authenticated(admin)).send({ ...putBody(event), ...change });
    expect(response.status, JSON.stringify(change)).toBe(409);
  }
  expect(await prisma.event.findUnique({ where: { id: event.id } })).toEqual(event);
  expect(await prisma.booking.findUnique({ where: { id: history.id } })).toEqual(history);
});

it("allows descriptive edits to an already-started event without changing its booking history", async () => {
  const admin = await seedUser("ADMIN");
  const event = await seedEvent({ dateTime: now, eventCode: "BOOK-API-" + randomUUID().toUpperCase() });
  const history = await seedHistory(event.id, admin.id);

  const response = await request(app).put("/api/events/" + event.id)
    .set("Authorization", authenticated(admin)).send({ ...putBody(event), name: "Corrected name", venue: "New hall", category: "Arts" });

  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({
    ...putBody(event), name: "Corrected name", venue: "New hall", category: "Arts",
  });
  await expectInventory(event.id, 3, 1);
  expect(await prisma.booking.findUnique({ where: { id: history.id } })).toEqual(history);
});
