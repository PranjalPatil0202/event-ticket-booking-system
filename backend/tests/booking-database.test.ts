import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";

const maxTickets = 2_147_483_647;
const maxEventPrice = "9999999999.99";
const maxBookingTotal = "21474836469978525163.53";

let databaseVerified = false;
let bookingTableExists = false;
let bookingId: string;
let userId: string;
let eventId: string;

beforeAll(async () => {
  const [database] = await prisma.$queryRaw<{ name: string; hasBookings: boolean }[]>`
    SELECT current_database() AS name, to_regclass('"Booking"') IS NOT NULL AS "hasBookings"
  `;
  if (database?.name !== "event_ticket_booking_test") {
    throw new Error("Booking fixtures require the dedicated test database");
  }
  databaseVerified = true;
  bookingTableExists = database.hasBookings;
});

beforeEach(async () => {
  if (!databaseVerified) throw new Error("Booking fixture database was not verified");
  bookingId = randomUUID();
  userId = randomUUID();
  eventId = randomUUID();

  await prisma.user.create({
    data: {
      id: userId,
      name: "Booking Fixture",
      email: "booking-" + userId + "@example.com",
      passwordHash: "unused-in-database-tests",
    },
  });
  await prisma.event.create({
    data: {
      id: eventId,
      eventCode: "BOOKING-" + eventId,
      name: "Booking Fixture",
      venue: "Town Hall",
      category: "Technology",
      dateTime: new Date("2030-01-01T00:00:00Z"),
      price: maxEventPrice,
      availableSeats: maxTickets,
    },
  });
});

afterEach(async () => {
  if (!databaseVerified) return;

  if (bookingTableExists) {
    await prisma.$executeRaw`DELETE FROM "Booking" WHERE id = ${bookingId}::uuid`;
  }
  await prisma.event.deleteMany({ where: { id: eventId } });
  await prisma.user.deleteMany({ where: { id: userId } });
});

afterAll(() => prisma.$disconnect());

function insertBooking({
  user = userId,
  event = eventId,
  tickets = "2",
  total = "25.50",
} = {}) {
  return prisma.$executeRaw`
    INSERT INTO "Booking" (id, "userId", "eventId", "ticketQuantity", "totalPrice")
    VALUES (${bookingId}::uuid, ${user}::uuid, ${event}::uuid, ${tickets}::int, ${total}::numeric)
  `;
}

function databaseError(code: string) {
  return { code: "P2010", meta: { code } };
}

it("links a booking to its user and event and supplies status and timestamp defaults", async () => {
  await insertBooking();

  const rows = await prisma.$queryRaw`
    SELECT b.id, u.id AS "userId", e.id AS "eventId", b."ticketQuantity",
           b.status::text, b."bookedAt"
    FROM "Booking" b
    JOIN "User" u ON b."userId" = u.id
    JOIN "Event" e ON b."eventId" = e.id
    WHERE b.id = ${bookingId}::uuid
  `;

  expect(rows).toEqual([{
    id: bookingId, userId, eventId, ticketQuantity: 2, status: "CONFIRMED", bookedAt: expect.any(Date),
  }]);
});

it("enforces UUID primary-key uniqueness", async () => {
  await insertBooking();

  await expect(insertBooking()).rejects.toMatchObject(databaseError("23505"));
});

it.each(["0", "-1"])("rejects a ticket quantity of %s", async (tickets) => {
  await expect(insertBooking({ tickets })).rejects.toMatchObject(databaseError("23514"));
});

it("stores the maximum booking value from event limits without losing cents", async () => {
  await insertBooking({ tickets: String(maxTickets), total: maxBookingTotal });

  const rows = await prisma.$queryRaw`
    SELECT "ticketQuantity", "totalPrice"::text AS total
    FROM "Booking" WHERE id = ${bookingId}::uuid
  `;

  expect(rows).toEqual([{ ticketQuantity: maxTickets, total: maxBookingTotal }]);
});

it("rejects a total beyond the column precision", async () => {
  await expect(insertBooking({ total: "100000000000000000000.00" }))
    .rejects.toMatchObject(databaseError("22003"));
});

it.each(["-0.01", "NaN"])("rejects an invalid monetary total of %s", async (total) => {
  await expect(insertBooking({ total })).rejects.toMatchObject(databaseError("23514"));
});

it("allows bookings for free events", async () => {
  await prisma.event.update({ where: { id: eventId }, data: { price: "0.00" } });

  await expect(insertBooking({ total: "0.00" })).resolves.toBe(1);
});

it.each(["user", "event"] as const)("rejects a missing %s foreign key", async (parent) => {
  await expect(insertBooking({ [parent]: randomUUID() })).rejects.toMatchObject(databaseError("23503"));
});

it("preserves booking history when a user or event is deleted", async () => {
  await insertBooking();
  await prisma.$executeRaw`UPDATE "Booking" SET status = 'CANCELLED' WHERE id = ${bookingId}::uuid`;

  await expect(prisma.$executeRaw`DELETE FROM "User" WHERE id = ${userId}::uuid`)
    .rejects.toMatchObject({
      code: "P2010",
      meta: { code: expect.stringMatching(/^(23001|23503)$/), message: expect.stringContaining("Booking_userId_fkey") },
    });
  await expect(prisma.$executeRaw`DELETE FROM "Event" WHERE id = ${eventId}::uuid`)
    .rejects.toMatchObject({
      code: "P2010",
      meta: { code: expect.stringMatching(/^(23001|23503)$/), message: expect.stringContaining("Booking_eventId_fkey") },
    });

  const rows = await prisma.$queryRaw`SELECT status::text FROM "Booking" WHERE id = ${bookingId}::uuid`;
  expect(rows).toEqual([{ status: "CANCELLED" }]);
});
