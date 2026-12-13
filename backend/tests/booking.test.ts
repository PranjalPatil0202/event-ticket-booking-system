import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import request, { type Response, type Test } from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client.js";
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

describe("booking concurrency", () => {
  const lockClient = new PrismaClient();

  beforeAll(async () => {
    const [database] = await lockClient.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    if (database?.name !== "event_ticket_booking_test") {
      throw new Error("The lock connection must use the dedicated test database");
    }
  });
  afterAll(() => lockClient.$disconnect());

  async function observeWaiters(transaction: Prisma.TransactionClient, holder: number, expected: number) {
    const deadline = performance.now() + 3000;
    do {
      // Include indirect waiters queued behind another request for the same lock.
      const [waiters] = await transaction.$queryRaw<{ count: number }[]>`
        WITH RECURSIVE waiting(pid) AS (
          SELECT ${holder}::integer
          UNION
          SELECT locks.pid
          FROM (SELECT DISTINCT pid FROM pg_locks WHERE NOT granted AND pid IS NOT NULL) locks
          JOIN waiting ON waiting.pid = ANY(pg_blocking_pids(locks.pid))
        )
        SELECT (count(*) - 1)::integer AS count FROM waiting
      `;
      if (waiters.count >= expected) return;
      await delay(10);
    } while (performance.now() < deadline);

    throw new Error("Did not observe " + expected + " requests waiting on the event lock");
  }

  async function queueOnEvent(eventId: string, requests: Test[], beforeRelease?: () => void) {
    const pending: Promise<Response>[] = [];
    try {
      await lockClient.$transaction(async (transaction) => {
        const [row] = await transaction.$queryRaw<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE
        `;
        if (!row) throw new Error("Event fixture is missing");

        for (const operation of requests) {
          const response = operation.then((result) => result);
          pending.push(response);
          void response.catch(() => {});
          await observeWaiters(transaction, row.pid, pending.length);
        }
        beforeRelease?.();
      }, { timeout: 12_000 });
      return await Promise.all(pending);
    } finally {
      // The lock transaction has ended. Drain requests before fixture cleanup.
      await Promise.allSettled(pending);
    }
  }

  function purchase(eventId: string, user: { id: string; role: Role }, tickets: number) {
    return request(app).post(bookPath(eventId))
      .set("Authorization", authenticated(user)).send({ tickets });
  }

  async function expectCommittedPurchases(
    eventId: string,
    initialSeats: number,
    responses: Response[],
    expectedSuccesses: number,
  ) {
    const accepted = responses.filter(({ status }) => status === 201);
    const saved = await prisma.booking.findMany({ where: { eventId } });

    expect(accepted).toHaveLength(expectedSuccesses);
    expect(saved.map((booking) => ({
      id: booking.id, userId: booking.userId, tickets: booking.ticketQuantity,
      total: booking.totalPrice.toFixed(2), status: booking.status,
    }))).toEqual(expect.arrayContaining(accepted.map(({ body }) => ({
      id: body.id, userId: body.userId, tickets: body.ticketQuantity,
      total: body.totalPrice, status: "CONFIRMED",
    }))));
    await expectInventory(
      eventId,
      initialSeats - saved.reduce((sum, booking) => sum + booking.ticketQuantity, 0),
      expectedSuccesses,
    );
  }

  it.each([
    { label: "last seat", capacity: 1, tickets: [1, 1], statuses: [201, 409] },
    { label: "excess demand", capacity: 5, tickets: [2, 2, 2], statuses: [201, 201, 409] },
    { label: "within capacity", capacity: 6, tickets: [1, 2, 3], statuses: [201, 201, 201] },
  ])("keeps inventory and bookings consistent under $label", async ({ capacity, tickets, statuses }) => {
    const event = await seedEvent({ availableSeats: capacity });
    const buyers = await Promise.all(tickets.map(() => seedUser()));

    const responses = await queueOnEvent(event.id, buyers.map((buyer, index) => purchase(event.id, buyer, tickets[index])));
    expect(responses.map(({ status }) => status).sort()).toEqual(statuses);
    for (const [index, response] of responses.entries()) {
      if (response.status === 201) {
        expect(response.body).toMatchObject({
          userId: buyers[index].id, ticketQuantity: tickets[index],
          totalPrice: event.price.times(tickets[index]).toFixed(2),
        });
      } else {
        expect(response.body).toEqual({ error: "Not enough seats available." });
      }
    }
    await expectCommittedPurchases(event.id, capacity, responses, statuses.filter((status) => status === 201).length);
  });

  it("rejects a queued booking when the event reaches its exact start before lock release", async () => {
    const dateTime = new Date(now.getTime() + 1);
    const event = await seedEvent({ dateTime });
    const buyer = await seedUser();

    const [response] = await queueOnEvent(event.id, [purchase(event.id, buyer, 1)], () => {
      vi.setSystemTime(dateTime);
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "Event has already started." });
    await expectInventory(event.id, 3, 0);
  });

  it("restores inventory after an insert failure so the next waiter can take the seat", async () => {
    const event = await seedEvent({ availableSeats: 1 });
    const buyer = await seedUser();
    const missingBuyer = { id: randomUUID(), role: "USER" } as const;
    const [failed, accepted] = await queueOnEvent(event.id, [
      purchase(event.id, missingBuyer, 1), purchase(event.id, buyer, 1),
    ]);

    expect(failed.status).toBe(500);
    expect(failed.body).toEqual({ error: "Internal server error." });
    expect(accepted.status).toBe(201);
    expect(accepted.body.userId).toBe(buyer.id);
    await expectCommittedPurchases(event.id, 1, [failed, accepted], 1);
  });

  it.each(["price", "inventory", "deletion"] as const)(
    "serializes a booking racing an admin %s change",
    async (change) => {
      const event = await seedEvent({ eventCode: "BOOK-API-" + randomUUID().toUpperCase() });
      const [buyer, admin] = await Promise.all([seedUser(), seedUser("ADMIN")]);
      const path = "/api/events/" + event.id;
      const mutation = change === "deletion"
        ? request(app).delete(path).set("Authorization", authenticated(admin))
        : request(app).put(path).set("Authorization", authenticated(admin)).send({
            ...putBody(event),
            ...(change === "price" ? { price: "10.25" } : { availableSeats: 5 }),
          });

      const [booking, modified] = await queueOnEvent(event.id, [purchase(event.id, buyer, 2), mutation]);

      if (change === "deletion" && modified.status === 204) {
        expect(booking.status).toBe(404);
        expect(await prisma.event.findUnique({ where: { id: event.id } })).toBeNull();
        expect(await prisma.booking.count({ where: { eventId: event.id } })).toBe(0);
        return;
      }

      expect(booking.status).toBe(201);
      // Either serial order is valid. An admin write that wins must be visible
      // to booking; an admin write that loses must preserve the booked event.
      expect(change === "deletion" ? [409] : [200, 409]).toContain(modified.status);
      const price = change === "price" && modified.status === 200 ? "10.25" : "25.50";
      const capacity = change === "inventory" && modified.status === 200 ? 5 : 3;
      expect(booking.body.totalPrice).toBe(price === "10.25" ? "20.50" : "51.00");
      const savedEvent = await prisma.event.findUnique({ where: { id: event.id } });
      expect(savedEvent?.price.toFixed(2)).toBe(price);
      await expectCommittedPurchases(event.id, capacity, [booking], 1);
    },
  );

  it("cannot create a booking after a queued admin delete gets the event lock first", async () => {
    const event = await seedEvent();
    const [buyer, admin] = await Promise.all([seedUser(), seedUser("ADMIN")]);
    const remove = request(app).delete("/api/events/" + event.id)
      .set("Authorization", authenticated(admin));

    const [removed, booking] = await queueOnEvent(event.id, [remove, purchase(event.id, buyer, 1)]);

    expect(removed.status).toBe(204);
    expect(booking.status).toBe(404);
    expect(booking.body).toEqual({ error: "Event not found." });
    expect(await prisma.event.findUnique({ where: { id: event.id } })).toBeNull();
    expect(await prisma.booking.count({ where: { eventId: event.id } })).toBe(0);
  });

  it("restores seats once under concurrent cancellation requests", async () => {
    const owner = await seedUser();
    const event = await seedEvent({ availableSeats: 1 });
    const booking = await confirmedBooking(owner.id, event.id);

    const responses = await queueOnEvent(event.id, [cancel(booking.id, owner), cancel(booking.id, owner)]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await prisma.booking.findUnique({ where: { id: booking.id } }))
      .toEqual({ ...booking, status: "CANCELLED" });
    await expectInventory(event.id, 3, 1);
  });

  it("uses restored inventory when a booking follows a concurrent cancellation", async () => {
    const [owner, buyer] = await Promise.all([seedUser(), seedUser()]);
    const event = await seedEvent({ availableSeats: 0 });
    const booking = await confirmedBooking(owner.id, event.id);

    const [cancelled, purchased] = await queueOnEvent(event.id, [cancel(booking.id, owner), purchase(event.id, buyer, 1)]);

    expect([cancelled.status, purchased.status]).toEqual([200, 201]);
    expect(await prisma.booking.findUnique({ where: { id: booking.id } }))
      .toEqual({ ...booking, status: "CANCELLED" });
    expect(await prisma.booking.findUnique({ where: { id: purchased.body.id } }))
      .toMatchObject({ userId: buyer.id, ticketQuantity: 1, status: "CONFIRMED" });
    await expectInventory(event.id, 1, 2);
  });

  it("rechecks the exact event start after a cancellation waits for the lock", async () => {
    const dateTime = new Date(now.getTime() + 1);
    const event = await seedEvent({ dateTime });
    const owner = await seedUser();
    const booking = await confirmedBooking(owner.id, event.id);

    const [response] = await queueOnEvent(event.id, [cancel(booking.id, owner)], () => {
      vi.setSystemTime(dateTime);
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "Event has already started." });
    expect(await prisma.booking.findUnique({ where: { id: booking.id } })).toEqual(booking);
    await expectInventory(event.id, 3, 1);
  });

  it("keeps both increments when concurrent admins add seats", async () => {
    const [event, first, second] = await Promise.all([seedEvent(), seedUser("ADMIN"), seedUser("ADMIN")]);
    const responses = await queueOnEvent(event.id, [
      addSeatsRequest(event.id, first).send({ seats: 2 }),
      addSeatsRequest(event.id, second).send({ seats: 4 }),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    expect(responses[0].body.availableSeats).toBe(5);
    expect(responses[1].body.availableSeats).toBe(9);
    await expectInventory(event.id, 9, 0);
  });


  it("preserves cancellation capacity across queued booking and seat addition", async () => {
    const [event, admin, buyer] = await Promise.all([
      seedEvent({ availableSeats: 2_147_483_646 }), seedUser("ADMIN"), seedUser(),
    ]);
    const [booked, ...increments] = await queueOnEvent(event.id, [
      purchase(event.id, buyer, 2),
      addSeatsRequest(event.id, admin).send({ seats: 1 }),
      addSeatsRequest(event.id, admin).send({ seats: 1 }),
    ]);

    expect(booked.status).toBe(201);
    expect(increments.map(({ status }) => status).sort()).toEqual([200, 409]);
    await expectInventory(event.id, 2_147_483_645, 1);
    expect((await cancel(booked.body.id, buyer)).status).toBe(200);
    await expectInventory(event.id, 2_147_483_647, 1);
  });
  it("lets only one concurrent increment reach the inventory limit", async () => {
    const [event, admin] = await Promise.all([
      seedEvent({ availableSeats: 2_147_483_646 }), seedUser("ADMIN"),
    ]);
    const responses = await queueOnEvent(event.id, [
      addSeatsRequest(event.id, admin).send({ seats: 1 }),
      addSeatsRequest(event.id, admin).send({ seats: 1 }),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    await expectInventory(event.id, 2_147_483_647, 0);
  });

  it("serializes seat addition and a purchase against the new inventory", async () => {
    const [event, admin, buyer] = await Promise.all([
      seedEvent({ availableSeats: 0 }), seedUser("ADMIN"), seedUser(),
    ]);
    const [added, booked] = await queueOnEvent(event.id, [
      addSeatsRequest(event.id, admin).send({ seats: 4 }), purchase(event.id, buyer, 3),
    ]);

    expect([added.status, booked.status]).toEqual([200, 201]);
    expect(added.body.availableSeats).toBe(4);
    await expectCommittedPurchases(event.id, 4, [booked], 1);
  });

  it("keeps the admin increase and the seats restored by a concurrent cancellation", async () => {
    const [event, admin, buyer] = await Promise.all([
      seedEvent({ availableSeats: 1 }), seedUser("ADMIN"), seedUser(),
    ]);
    const booking = await confirmedBooking(buyer.id, event.id);
    const [cancelled, added] = await queueOnEvent(event.id, [
      cancel(booking.id, buyer), addSeatsRequest(event.id, admin).send({ seats: 4 }),
    ]);

    expect([cancelled.status, added.status]).toEqual([200, 200]);
    expect(added.body.availableSeats).toBe(7);
    expect(await prisma.booking.findUnique({ where: { id: booking.id } }))
      .toEqual({ ...booking, status: "CANCELLED" });
    await expectInventory(event.id, 7, 1);
  });

  it("rechecks the event start when an admin seat addition waits for the lock", async () => {
    const dateTime = new Date(now.getTime() + 1);
    const [event, admin] = await Promise.all([seedEvent({ dateTime }), seedUser("ADMIN")]);
    const [response] = await queueOnEvent(event.id, [addSeatsRequest(event.id, admin).send({ seats: 2 })], () => {
      vi.setSystemTime(dateTime);
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "Event has already started." });
    await expectInventory(event.id, 3, 0);
  });

  it("uses the committed admin price and inventory when booking gets the lock second", async () => {
    const event = await seedEvent({ eventCode: "BOOK-API-" + randomUUID().toUpperCase(), availableSeats: 1 });
    const [buyer, admin] = await Promise.all([seedUser(), seedUser("ADMIN")]);
    const update = request(app).put("/api/events/" + event.id)
      .set("Authorization", authenticated(admin))
      .send({ ...putBody(event), price: "10.25", availableSeats: 5 });

    const [modified, booking] = await queueOnEvent(event.id, [update, purchase(event.id, buyer, 2)]);

    expect(modified.status).toBe(200);
    expect(booking.status).toBe(201);
    expect(booking.body.totalPrice).toBe("20.50");
    await expectCommittedPurchases(event.id, 5, [booking], 1);
  });
});

describe("GET /api/bookings/me", () => {
  const path = "/api/bookings/me";

  function getMine(user: { id: string; role: Role }) {
    return request(app).get(path).set("Authorization", authenticated(user));
  }

  function addBooking(userId: string, eventId: string, overrides: Partial<Prisma.BookingUncheckedCreateInput> = {}) {
    return prisma.booking.create({
      data: {
        userId, eventId, ticketQuantity: 2, totalPrice: "41.25",
        bookedAt: new Date("2079-12-01T10:30:00+05:30"), ...overrides,
      },
    });
  }

  it("rejects missing and invalid credentials", async () => {
    const missing = await request(app).get(path);
    const invalid = await request(app).get(path).set("Authorization", "Bearer invalid");

    expect(missing.status).toBe(401);
    expect(invalid.status).toBe(401);
  });

  it.each(["USER", "ADMIN"] as const)("returns only the authenticated %s account's bookings", async (role) => {
    const owner = await seedUser(role);
    const other = await seedUser();
    const event = await seedEvent();
    const own = await addBooking(owner.id, event.id);
    await addBooking(other.id, event.id);

    const response = await getMine(owner).set("X-User-Id", other.id);

    expect(response.status).toBe(200);
    expect(response.body.map((booking: { id: string }) => booking.id)).toEqual([own.id]);
  });

  it("returns an empty array even when other accounts have bookings", async () => {
    const owner = await seedUser();
    const other = await seedUser();
    const event = await seedEvent();
    await addBooking(other.id, event.id);

    const response = await getMine(owner);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("returns both statuses and past and future events with stored totals and only public fields", async () => {
    const owner = await seedUser();
    const past = await seedEvent({ dateTime: new Date("2079-12-31T08:00:00+05:30"), price: "50.00" });
    const upcoming = await seedEvent({ price: "30.00" });
    const confirmed = await addBooking(owner.id, past.id);
    const cancelled = await addBooking(owner.id, upcoming.id, {
      status: "CANCELLED", totalPrice: "23.70", bookedAt: new Date("2079-12-02T05:00:00Z"),
    });

    const response = await getMine(owner);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      {
        id: cancelled.id, ticketQuantity: 2, totalPrice: "23.70",
        bookedAt: "2079-12-02T05:00:00.000Z", status: "CANCELLED",
        event: {
          id: upcoming.id, eventCode: upcoming.eventCode, name: "Concert", venue: "Hall",
          category: "Music", dateTime: "2080-01-02T00:00:00.000Z", price: "30.00",
        },
      },
      {
        id: confirmed.id, ticketQuantity: 2, totalPrice: "41.25",
        bookedAt: "2079-12-01T05:00:00.000Z", status: "CONFIRMED",
        event: {
          id: past.id, eventCode: past.eventCode, name: "Concert", venue: "Hall",
          category: "Music", dateTime: "2079-12-31T02:30:00.000Z", price: "50.00",
        },
      },
    ]);
  });

  it("sorts by newest booking time then ascending UUID", async () => {
    const owner = await seedUser();
    const event = await seedEvent();
    const [lowerId, higherId] = [randomUUID(), randomUUID()].sort();
    const earlier = await addBooking(owner.id, event.id, { bookedAt: new Date("2079-01-01T00:00:00Z") });
    await addBooking(owner.id, event.id, { id: higherId });
    const later = await addBooking(owner.id, event.id, { bookedAt: new Date("2079-12-30T00:00:00Z") });
    await addBooking(owner.id, event.id, { id: lowerId });

    const response = await getMine(owner);

    expect(response.status).toBe(200);
    expect(response.body.map((booking: { id: string }) => booking.id))
      .toEqual([later.id, lowerId, higherId, earlier.id]);
  });

  it("rejects attempts to supply query parameters", async () => {
    const owner = await seedUser("ADMIN");
    const other = await seedUser();

    for (const query of [{ userId: other.id }, { sort: "asc" }, { status: ["CONFIRMED", "CANCELLED"] }]) {
      const response = await getMine(owner).query(query);
      expect(response.status).toBe(400);
    }
  });
});

function cancelPath(id: string) {
  return "/api/bookings/" + id + "/cancel";
}

function cancel(id: string, user: { id: string; role: Role }) {
  return request(app).post(cancelPath(id)).set("Authorization", authenticated(user));
}

function confirmedBooking(userId: string, eventId: string) {
  return prisma.booking.create({ data: { userId, eventId, ticketQuantity: 2, totalPrice: "41.25" } });
}

describe("booking cancellation", () => {
  it("requires valid authentication to cancel", async () => {
    const missing = await request(app).post(cancelPath(randomUUID()));
    const invalid = await request(app).post(cancelPath(randomUUID())).set("Authorization", "Bearer bad");
    expect([missing.status, invalid.status]).toEqual([401, 401]);
  });

  it.each(["USER", "ADMIN"] as const)("hides another owner's booking from %s", async (role) => {
    const owner = await seedUser();
    const other = await seedUser(role);
    const event = await seedEvent();
    const booking = await confirmedBooking(owner.id, event.id);
    const missing = await cancel(randomUUID(), other);
    const forbidden = await cancel(booking.id, other);

    expect(missing.status).toBe(404);
    expect(forbidden.status).toBe(404);
    expect(missing.body).toEqual({ error: "Booking not found." });
    expect(forbidden.body).toEqual(missing.body);
    expect(await prisma.booking.findUnique({ where: { id: booking.id } })).toEqual(booking);
    await expectInventory(event.id, 3, 1);
  });

  it("rejects invalid UUIDs and unexpected body fields", async () => {
    const owner = await seedUser();
    const event = await seedEvent();
    const booking = await confirmedBooking(owner.id, event.id);
    expect((await cancel("invalid", owner)).status).toBe(400);
    expect((await cancel("%ZZ", owner)).status).toBe(400);
    expect((await cancel(booking.id, owner).send({ status: "CANCELLED" })).status).toBe(400);
    expect(await prisma.booking.findUnique({ where: { id: booking.id } })).toEqual(booking);
    await expectInventory(event.id, 3, 1);
  });

  it("rejects an already cancelled booking without restoring seats", async () => {
    const owner = await seedUser();
    const event = await seedEvent();
    const booking = await seedHistory(event.id, owner.id);
    const response = await cancel(booking.id, owner);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "Booking is already cancelled." });
    expect(await prisma.booking.findUnique({ where: { id: booking.id } })).toEqual(booking);
    await expectInventory(event.id, 3, 1);
  });

  it("rejects cancellation at or after the event start without writing", async () => {
    const owner = await seedUser();
    for (const dateTime of [now, new Date(now.getTime() - 1)]) {
      const event = await seedEvent({ dateTime });
      const booking = await confirmedBooking(owner.id, event.id);
      const response = await cancel(booking.id, owner);

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: "Event has already started." });
      expect(await prisma.booking.findUnique({ where: { id: booking.id } })).toEqual(booking);
      await expectInventory(event.id, 3, 1);
    }
  });
});

describe("atomic booking cancellation", () => {
  it.each(["USER", "ADMIN"] as const)("cancels a %s booking and restores the original quantity once", async (role) => {
    const owner = await seedUser(role);
    const event = await seedEvent({ availableSeats: 1 });
    const booking = await confirmedBooking(owner.id, event.id);

    const response = await cancel(booking.id, owner).send({});
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: booking.id, userId: owner.id, eventId: event.id, ticketQuantity: 2,
      totalPrice: "41.25", bookedAt: booking.bookedAt.toISOString(), status: "CANCELLED",
    });
    const repeated = await cancel(booking.id, owner);
    expect(repeated.status).toBe(409);
    expect(await prisma.booking.findUnique({ where: { id: booking.id } }))
      .toEqual({ ...booking, status: "CANCELLED" });
    await expectInventory(event.id, 3, 1);
  });

  it("rolls back the status change when restoring seats would overflow", async () => {
    const owner = await seedUser();
    const event = await seedEvent({ availableSeats: 2_147_483_646 });
    const booking = await confirmedBooking(owner.id, event.id);

    const response = await cancel(booking.id, owner);
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "Restoring seats would exceed the inventory limit." });
    expect(await prisma.booking.findUnique({ where: { id: booking.id } })).toEqual(booking);
    await expectInventory(event.id, 2_147_483_646, 1);

    await prisma.event.update({ where: { id: event.id }, data: { availableSeats: 2_147_483_645 } });
    expect((await cancel(booking.id, owner)).status).toBe(200);
    await expectInventory(event.id, 2_147_483_647, 1);
  });
});

describe("cancellation request boundaries", () => {
  it("rejects a non-JSON body without cancelling the booking", async () => {
    const owner = await seedUser();
    const event = await seedEvent();
    const booking = await confirmedBooking(owner.id, event.id);

    const response = await cancel(booking.id, owner).type("form").send({ userId: randomUUID() });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid cancellation request." });
    expect(await prisma.booking.findUnique({ where: { id: booking.id } })).toEqual(booking);
    await expectInventory(event.id, 3, 1);
  });

  it("rejects an oversized JSON body as invalid input without changing the booking", async () => {
    const owner = await seedUser();
    const event = await seedEvent();
    const booking = await confirmedBooking(owner.id, event.id);

    const response = await cancel(booking.id, owner).send({ extra: "x".repeat(110 * 1024) });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid cancellation request." });
    expect(await prisma.booking.findUnique({ where: { id: booking.id } })).toEqual(booking);
    await expectInventory(event.id, 3, 1);
  });
});

describe("complete booking workflow", () => {
  it("preserves history through creation, multiple buyers, cancellation and rebooking", async () => {
    const [admin, firstBuyer, secondBuyer] = await Promise.all([seedUser("ADMIN"), seedUser(), seedUser()]);
    const details = {
      eventCode: "BOOK-API-" + randomUUID().toUpperCase(), name: "Evening show", venue: "Hall",
      category: "Music", dateTime: "2080-01-02T00:00:00.000Z", price: "12.35", availableSeats: 3,
    };
    const created = await request(app).post("/api/events").set("Authorization", authenticated(admin)).send(details);
    if (created.status === 201 && typeof created.body.id === "string") events.add(created.body.id);
    expect(created.status).toBe(201);
    const eventId: string = created.body.id;
    const eventPath = "/api/events/" + eventId;
    const purchase = (buyer: typeof firstBuyer, tickets: number) =>
      request(app).post(bookPath(eventId)).set("Authorization", authenticated(buyer)).send({ tickets });
    const history = (buyer: typeof firstBuyer) =>
      request(app).get("/api/bookings/me").set("Authorization", authenticated(buyer));

    const first = await purchase(firstBuyer, 2);
    const second = await purchase(secondBuyer, 1);
    expect([first.status, second.status]).toEqual([201, 201]);
    await expectInventory(eventId, 0, 2);
    expect((await history(firstBuyer)).body).toEqual([
      expect.objectContaining({ id: first.body.id, status: "CONFIRMED", totalPrice: "24.70" }),
    ]);

    expect((await cancel(first.body.id, firstBuyer)).status).toBe(200);
    await expectInventory(eventId, 2, 2);
    expect((await cancel(second.body.id, secondBuyer)).status).toBe(200);
    await expectInventory(eventId, 3, 2);

    const deleted = await request(app).delete(eventPath).set("Authorization", authenticated(admin));
    const repriced = await request(app).put(eventPath).set("Authorization", authenticated(admin))
      .send({ ...details, price: "13.00" });
    const renamed = await request(app).put(eventPath).set("Authorization", authenticated(admin))
      .send({ ...details, name: "Evening show encore" });
    expect([deleted.status, repriced.status, renamed.status]).toEqual([409, 409, 200]);

    const rebooked = await purchase(firstBuyer, 3);
    expect(rebooked.status).toBe(201);
    await expectInventory(eventId, 0, 3);

    const firstHistory = await history(firstBuyer);
    expect(firstHistory.status).toBe(200);
    expect(firstHistory.body).toHaveLength(2);
    expect(firstHistory.body).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: first.body.id, totalPrice: first.body.totalPrice, bookedAt: first.body.bookedAt, status: "CANCELLED",
        event: expect.objectContaining({ name: "Evening show encore", price: "12.35" }),
      }),
      expect.objectContaining({ id: rebooked.body.id, status: "CONFIRMED", totalPrice: "37.05" }),
    ]));
    expect((await history(secondBuyer)).body).toEqual([
      expect.objectContaining({
        id: second.body.id, status: "CANCELLED", totalPrice: second.body.totalPrice, bookedAt: second.body.bookedAt,
      }),
    ]);

    vi.setSystemTime(new Date(details.dateTime));
    const purchaseAtStart = await purchase(secondBuyer, 1);
    const cancelAtStart = await cancel(rebooked.body.id, firstBuyer);
    for (const response of [purchaseAtStart, cancelAtStart]) {
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: "Event has already started." });
    }
    expect(await prisma.booking.findUnique({ where: { id: rebooked.body.id } }))
      .toMatchObject({ status: "CONFIRMED" });
    await expectInventory(eventId, 0, 3);
  });

  it("rejects malformed JSON without mutating a confirmed booking", async () => {
    const owner = await seedUser();
    const event = await seedEvent();
    const booking = await confirmedBooking(owner.id, event.id);

    const response = await cancel(booking.id, owner).type("json").send("{");

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid cancellation request." });
    expect(await prisma.booking.findUnique({ where: { id: booking.id } })).toEqual(booking);
    await expectInventory(event.id, 3, 1);
  });
});

function addSeatsPath(id: string) {
  return "/api/events/" + id + "/add-seats";
}

function addSeatsRequest(id: string, user: { id: string; role: Role }) {
  return request(app).post(addSeatsPath(id)).set("Authorization", authenticated(user));
}

describe("admin seat addition validation", () => {
  it("requires a valid JWT before adding seats", async () => {
    const event = await seedEvent();
    const missing = await request(app).post(addSeatsPath(event.id)).send({ seats: 1 });
    const invalid = await request(app).post(addSeatsPath(event.id))
      .set("Authorization", "Bearer invalid").send({ seats: 1 });

    expect([missing.status, invalid.status]).toEqual([401, 401]);
    await expectInventory(event.id, 3, 0);
  });

  it("forbids a USER from adding seats", async () => {
    const [user, event] = await Promise.all([seedUser(), seedEvent()]);
    const response = await addSeatsRequest(event.id, user).send({ seats: 1 });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: "Forbidden." });
    await expectInventory(event.id, 3, 0);
  });

  it("rejects invalid event UUIDs and identifies a nonexistent event", async () => {
    const admin = await seedUser("ADMIN");
    for (const id of ["invalid", "%ZZ"]) {
      expect((await addSeatsRequest(id, admin).send({ seats: 1 })).status).toBe(400);
    }
    const missing = await addSeatsRequest(randomUUID(), admin).send({ seats: 1 });
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: "Event not found." });
  });

  it("rejects invalid quantities, extra fields and malformed bodies without mutating inventory", async () => {
    const [admin, event] = await Promise.all([seedUser("ADMIN"), seedEvent()]);
    for (const body of [{}, { seats: 0 }, { seats: -1 }, { seats: 1.5 }, { seats: "2" },
      { seats: 2_147_483_648 }, { seats: 1, availableSeats: 999 }, [{ seats: 1 }]]) {
      expect((await addSeatsRequest(event.id, admin).send(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await addSeatsRequest(event.id, admin)).status).toBe(400);
    expect((await addSeatsRequest(event.id, admin).type("form").send({ seats: 1 })).status).toBe(400);
    expect((await addSeatsRequest(event.id, admin).type("json").send("{")).status).toBe(400);
    await expectInventory(event.id, 3, 0);
  });

  it("rejects adding seats at or after the event start", async () => {
    const admin = await seedUser("ADMIN");
    for (const dateTime of [now, new Date(now.getTime() - 1)]) {
      const event = await seedEvent({ dateTime });
      const response = await addSeatsRequest(event.id, admin).send({ seats: 1 });
      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: "Event has already started." });
      await expectInventory(event.id, 3, 0);
    }
  });
});

describe("atomic admin seat addition", () => {
  it("adds seats to a sold-out event and preserves event fields and booking records", async () => {
    const [admin, buyer, event] = await Promise.all([
      seedUser("ADMIN"), seedUser(), seedEvent({ availableSeats: 0 }),
    ]);
    const booking = await confirmedBooking(buyer.id, event.id);
    const cancelled = await seedHistory(event.id, buyer.id);

    const response = await addSeatsRequest(event.id, admin).send({ seats: 10 });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      ...event, availableSeats: 10, price: event.price.toFixed(2),
      dateTime: event.dateTime.toISOString(), createdAt: event.createdAt.toISOString(),
      updatedAt: expect.any(String),
    });
    const stored = await prisma.event.findUnique({ where: { id: event.id } });
    expect(stored).toEqual({ ...event, availableSeats: 10, updatedAt: new Date(response.body.updatedAt) });
    expect(await prisma.booking.findMany({ where: { eventId: event.id } }))
      .toEqual(expect.arrayContaining([booking, cancelled]));
    await expectInventory(event.id, 10, 2);
  });


  it("reserves room for every confirmed ticket while excluding cancelled history", async () => {
    const [event, admin, firstBuyer, secondBuyer] = await Promise.all([
      seedEvent({ availableSeats: 0 }), seedUser("ADMIN"), seedUser(), seedUser(),
    ]);
    const first = await confirmedBooking(firstBuyer.id, event.id);
    const second = await confirmedBooking(secondBuyer.id, event.id);
    await seedHistory(event.id, firstBuyer.id);
    const reserved = first.ticketQuantity + second.ticketQuantity;
    const remainingCapacity = 2_147_483_647 - reserved;

    const overflow = await addSeatsRequest(event.id, admin).send({ seats: remainingCapacity + 1 });
    expect(overflow.status).toBe(409);
    await expectInventory(event.id, 0, 3);

    const atLimit = await addSeatsRequest(event.id, admin).send({ seats: remainingCapacity });
    expect(atLimit.status).toBe(200);
    expect(atLimit.body.availableSeats).toBe(remainingCapacity);
    expect((await cancel(first.id, firstBuyer)).status).toBe(200);
    expect((await cancel(second.id, secondBuyer)).status).toBe(200);
    await expectInventory(event.id, 2_147_483_647, 3);
  });
  it("rejects overflow without changing the row and accepts the exact PostgreSQL limit", async () => {
    const [admin, event] = await Promise.all([
      seedUser("ADMIN"), seedEvent({ availableSeats: 2_147_483_646 }),
    ]);
    const overflow = await addSeatsRequest(event.id, admin).send({ seats: 2 });

    expect(overflow.status).toBe(409);
    expect(overflow.body).toEqual({ error: "Adding seats would exceed the inventory limit." });
    expect(await prisma.event.findUnique({ where: { id: event.id } })).toEqual(event);
    const atLimit = await addSeatsRequest(event.id, admin).send({ seats: 1 });
    expect(atLimit.status).toBe(200);
    await expectInventory(event.id, 2_147_483_647, 0);
  });
});
