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
