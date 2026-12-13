import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import type { Role } from "../src/generated/prisma/enums.js";
import { signAccessToken } from "../src/utils/jwt.js";

const users: string[] = [];
const codes: string[] = [];
const emails: string[] = [];
let isolated = false;
beforeAll(async () => {
  const [db] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (db.name !== "event_ticket_booking_test") throw new Error("Dedicated test database required");
  isolated = true;
});
afterEach(async () => {
  if (!isolated) return;
  await prisma.booking.deleteMany({ where: { userId: { in: users }, event: { eventCode: { in: codes } } } });
  await prisma.event.deleteMany({ where: { eventCode: { in: codes } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  users.length = codes.length = emails.length = 0;
});
afterAll(() => prisma.$disconnect());

function email() {
  const value = randomUUID() + "@example.com";
  emails.push(value);
  return value;
}
async function actor(role: Role = "ADMIN") {
  const user = await prisma.user.create({ data: { email: email(), name: "Test", passwordHash: "fixture", role } });
  users.push(user.id);
  return { id: user.id, auth: "Bearer " + signAccessToken(user) };
}
function details() {
  const eventCode = randomUUID().toUpperCase();
  codes.push(eventCode);
  return { eventCode, name: "Rooftop", venue: "Hall", category: "Music", dateTime: new Date(Date.now() + 86_400_000).toISOString(), price: "10.00", availableSeats: 6 };
}
async function event() {
  const fields = details();
  const row = await prisma.event.create({ data: fields });
  return { fields, row };
}
const seats = (id: string) => prisma.event.findUniqueOrThrow({ where: { id } }).then((row) => row.availableSeats);
const http = () => request(app);
const version = (updatedAt: string) => JSON.stringify(updatedAt);

it("rejects stale admin replacement under the event lock and accepts the current version", async () => {
  const [a, b, {fields, row}] = await Promise.all([actor(), actor(), event()]);
  const path = "/api/events/" + row.id;
  const increased = await http().post(path + "/add-seats").set("Authorization", b.auth).send({ seats: 3 });
  expect(increased.status).toBe(200);
  expect(increased.body.updatedAt > row.updatedAt.toISOString()).toBe(true);
  const stale = await http().put(path).set("Authorization", a.auth).set("If-Match", version(row.updatedAt.toISOString())).send({ ...fields, venue: "Stale venue" });
  expect(stale.status).toBe(412);
  expect(await seats(row.id)).toBe(9);
  const current = await http().put(path).set("Authorization", a.auth).set("If-Match", version(increased.body.updatedAt))
    .send({ ...fields, venue: "Current venue", availableSeats: 9 });
  expect(current.status).toBe(200);
  expect(current.body.venue).toBe("Current venue");
});

it("replays concurrent booking requests without spending seats twice and scopes keys to the user", async () => {
  const [a, b, {row}] = await Promise.all([actor("USER"), actor("USER"), event()]);
  const key = randomUUID();
  const book = (auth: string, tickets: number) => http().post("/api/events/" + row.id + "/book")
    .set("Authorization", auth).set("Idempotency-Key", key).send({ tickets });
  const [first, retry] = await Promise.all([book(a.auth, 2), book(a.auth, 2)]);
  expect([first.status, retry.status]).toEqual([201, 201]);
  expect(retry.body).toEqual(first.body);
  expect(await seats(row.id)).toBe(4);
  expect((await book(a.auth, 1)).status).toBe(409);
  expect((await book(b.auth, 1)).status).toBe(201);
  expect(await seats(row.id)).toBe(3);
});

it("records the original seat increase result and scopes its key separately from booking", async () => {
  const [admin, {row}] = await Promise.all([actor(), event()]);
  const key = randomUUID();
  const path = "/api/events/" + row.id;
  const add = (count: number) => http().post(path + "/add-seats").set("Authorization", admin.auth)
    .set("Idempotency-Key", key).send({ seats: count });
  const [first, retry] = await Promise.all([add(2), add(2)]);
  expect([first.status, retry.status]).toEqual([200, 200]);
  expect(retry.body).toEqual(first.body);
  expect((await add(3)).status).toBe(409);
  expect((await http().post(path + "/book").set("Authorization", admin.auth).set("Idempotency-Key", key).send({ tickets: 1 })).status).toBe(201);
  expect((await add(2)).body).toEqual(first.body);
  expect(await seats(row.id)).toBe(7);
});

it("does not record a failed booking as a success", async () => {
  const [admin, {row}] = await Promise.all([actor(), event()]);
  const key = randomUUID();
  const path = "/api/events/" + row.id;
  const book = () => http().post(path + "/book").set("Authorization", admin.auth).set("Idempotency-Key", key).send({ tickets: 7 });
  expect((await book()).status).toBe(409);
  await http().post(path + "/add-seats").set("Authorization", admin.auth).send({ seats: 2 });
  const first = await book();
  expect(first.status).toBe(201);
  expect((await book()).body).toEqual(first.body);
  expect(await seats(row.id)).toBe(1);
});

it.each(["registration", "creation", "update"])("rejects a NUL character before persistence during %s", async (flow) => {
  const invalid = "name\0suffix";
  const [admin, {fields, row}] = await Promise.all([actor(), event()]);
  const response = flow === "registration" ? await http().post("/api/auth/register").send({ email: email(), name: invalid, password: "test-password" })
    : flow === "creation" ? await http().post("/api/events").set("Authorization", admin.auth).send({ ...details(), name: invalid })
    : await http().put("/api/events/" + row.id).set("Authorization", admin.auth).send({ ...fields, venue: invalid });
  expect(response.status).toBe(400);
  expect(response.body.error).toMatch(/NUL/);
});

it("advances the event version even when the writer supplies the same timestamp", async () => {
  const { row } = await event();
  await prisma.$executeRaw`UPDATE "Event" SET "updatedAt" = "updatedAt" WHERE id = ${row.id}::uuid`;
  const updated = await prisma.event.findUniqueOrThrow({ where: { id: row.id } });
  expect(updated.updatedAt.getTime()).toBeGreaterThan(row.updatedAt.getTime());
});
