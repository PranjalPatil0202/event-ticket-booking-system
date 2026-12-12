import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import type { Prisma } from "../src/generated/prisma/client.js";
import type { Role } from "../src/generated/prisma/enums.js";
import { signAccessToken } from "../src/utils/jwt.js";

const now = new Date("2099-01-01T00:00:00.000Z");
const upcoming = new Date("2099-01-02T00:00:00.000Z");
const listPath = "/api/events";
const searchPath = "/api/events/search";
const fixtureIds = new Set<string>();
let verified = false;

beforeAll(async () => {
  const [database] = await prisma.$queryRaw<{ name: string }[]>`
    SELECT current_database() AS name
  `;
  if (database?.name !== "event_ticket_booking_test") {
    throw new Error("Event discovery fixtures require the dedicated test database");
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
      eventCode: "DISCOVERY-" + randomUUID().toUpperCase(),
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

function getEvents(path: string, role: Role = "USER") {
  const token = signAccessToken({ id: randomUUID(), role });
  return request(app).get(path).set("Authorization", "Bearer " + token);
}

it("requires authentication for event listing", async () => {
  const response = await request(app).get(listPath);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Authentication required." });
});

it("return strictly upcoming events including sold-out events", async () => {
  const past = await seedEvent({ dateTime: new Date(now.getTime() - 1) });
  const started = await seedEvent({ dateTime: now });
  const future = await seedEvent({ availableSeats: 0 });

  const response = await getEvents(listPath);

  expect(response.status).toBe(200);
  expect(response.body).toContainEqual(expect.objectContaining({
    id: future.id, availableSeats: 0, price: "25.50", dateTime: upcoming.toISOString(),
  }));
  expect(response.body).not.toContainEqual(expect.objectContaining({ id: past.id }));
  expect(response.body).not.toContainEqual(expect.objectContaining({ id: started.id }));
});

it("order upcoming events by start time then ID", async () => {
  const later = await seedEvent({ dateTime: new Date("2099-01-03T00:00:00Z") });
  const [lowerId, higherId] = [randomUUID(), randomUUID()].sort();
  const higher = await seedEvent({ id: higherId });
  const lower = await seedEvent({ id: lowerId });

  const response = await getEvents(listPath, "ADMIN");

  expect(response.status).toBe(200);
  const ids = [lower.id, higher.id, later.id];
  expect(response.body.filter((event: { id: string }) => ids.includes(event.id))
    .map((event: { id: string }) => event.id)).toEqual(ids);
});

it("cover an empty upcoming listing", async () => {
  vi.setSystemTime(new Date("9999-01-01T00:00:00.000Z"));

  const response = await getEvents(listPath);

  expect(response.status).toBe(200);
  expect(response.body).toEqual([]);
});

it("require authentication for event search", async () => {
  const response = await request(app).get(searchPath);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Authentication required." });
});

it("filter events by a partial name regardless of case", async () => {
  const marker = randomUUID();
  const match = await seedEvent({ name: "Craft " + marker });
  const other = await seedEvent({ name: "Other conference" });

  const response = await getEvents(searchPath).query({ name: marker.toUpperCase() });

  expect(response.status).toBe(200);
  expect(response.body.map((event: { id: string }) => event.id)).toEqual([match.id]);
  expect(response.body).not.toContainEqual(expect.objectContaining({ id: other.id }));
});

it("filter events by partial venue regardless of case", async () => {
  const marker = randomUUID();
  const match = await seedEvent({ venue: "Craft " + marker });
  await seedEvent({ venue: "No match" });

  const response = await getEvents(searchPath, "ADMIN").query({ venue: marker.toUpperCase() });

  expect(response.status).toBe(200);
  expect(response.body.map((event: { id: string }) => event.id)).toEqual([match.id]);
});

it("filter events by partial category regardless of case", async () => {
  const marker = randomUUID();
  const match = await seedEvent({ category: "Craft " + marker });
  await seedEvent({ category: "No match" });

  const response = await getEvents(searchPath, "ADMIN").query({ category: marker.toUpperCase() });

  expect(response.status).toBe(200);
  expect(response.body.map((event: { id: string }) => event.id)).toEqual([match.id]);
});

it("filter events by inclusive date bounds", async () => {
  const dateFrom = "2099-01-02T00:00:00.000Z";
  const dateTo = "2099-01-03T00:00:00.000Z";
  const lower = await seedEvent({ dateTime: new Date(dateFrom) });
  const upper = await seedEvent({ dateTime: new Date(dateTo) });
  const outside = await seedEvent({ dateTime: new Date("2099-01-04T00:00:00Z") });
  const earlier = await seedEvent({ dateTime: new Date("2099-01-01T01:00:00Z") });

  const response = await getEvents(searchPath).query({ dateFrom, dateTo });

  expect(response.status).toBe(200);
  expect(response.body).toContainEqual(expect.objectContaining({ id: lower.id }));
  expect(response.body).toContainEqual(expect.objectContaining({ id: upper.id }));
  expect(response.body).not.toContainEqual(expect.objectContaining({ id: outside.id }));
  expect(response.body).not.toContainEqual(expect.objectContaining({ id: earlier.id }));
});

it("filter events by inclusive minPrice", async () => {
  const boundary = await seedEvent({ price: "25.50" });
  const outside = await seedEvent({ price: "25.49" });

  const response = await getEvents(searchPath).query({ minPrice: "25.50" });

  expect(response.status).toBe(200);
  expect(response.body).toContainEqual(expect.objectContaining({ id: boundary.id, price: "25.50" }));
  expect(response.body).not.toContainEqual(expect.objectContaining({ id: outside.id }));
});

it("filter events by inclusive maxPrice", async () => {
  const boundary = await seedEvent({ price: "25.50" });
  const outside = await seedEvent({ price: "25.51" });

  const response = await getEvents(searchPath).query({ maxPrice: "25.50" });

  expect(response.status).toBe(200);
  expect(response.body).toContainEqual(expect.objectContaining({ id: boundary.id, price: "25.50" }));
  expect(response.body).not.toContainEqual(expect.objectContaining({ id: outside.id }));
});

it("match SQL wildcard characters literally", async () => {
  const marker = randomUUID();
  const literal = await seedEvent({ name: marker + "A%_Z" });
  await seedEvent({ name: marker + "ABZ" });

  const response = await getEvents(searchPath).query({ name: marker + "A%_Z" });

  expect(response.status).toBe(200);
  expect(response.body.map((event: { id: string }) => event.id)).toEqual([literal.id]);
});

it("reject unknown and structurally malformed search filters", async () => {
  for (const query of ["unexpected=x", "name[x]=a", "name=a&name=b", "name=%20"]) {
    const response = await getEvents(searchPath + "?" + query);

    expect(response.status, query).toBe(400);
  }
});

it("reject invalid URL encoding and NUL in search queries", async () => {
  for (const query of ["name=%ZZ", "name=%FF", "venue=%00"]) {
    const response = await getEvents(searchPath + "?" + query);

    expect(response.status, query).toBe(400);
  }
});

it("reject reversed date ranges", async () => {
  const response = await getEvents(searchPath).query({
    dateFrom: "2099-01-03T00:00:00Z",
    dateTo: "2099-01-02T00:00:00Z",
  });

  expect(response.status).toBe(400);
});

it("reject reversed price ranges", async () => {
  const response = await getEvents(searchPath).query({ minPrice: "10.01", maxPrice: "9.99" });

  expect(response.status).toBe(400);
});

it("reject query parameters on the unfiltered listing", async () => {
  const response = await getEvents(listPath).query({ name: "Craft" });

  expect(response.status).toBe(400);
});

it("combine search filters and retain only upcoming matches", async () => {
  const marker = randomUUID();
  const match = await seedEvent({ name: marker, availableSeats: 0 });
  await seedEvent({ name: marker, venue: "Elsewhere" });
  await seedEvent({ name: marker, category: "Sports" });
  await seedEvent({ name: marker, price: "25.51" });
  await seedEvent({ name: marker, dateTime: now });

  const response = await getEvents(searchPath).query({
    name: marker, venue: "hall", category: "tech", minPrice: "25.50", maxPrice: "25.50",
  });

  expect(response.status).toBe(200);
  expect(response.body.map((event: { id: string }) => event.id)).toEqual([match.id]);
});

it("return an empty search result when no event matches", async () => {
  const response = await getEvents(searchPath).query({ name: randomUUID() });

  expect(response.status).toBe(200);
  expect(response.body).toEqual([]);
});

it("reject invalid search dates and decimal amounts", async () => {
  const invalidQueries = [
    { dateFrom: "2099-02-30T00:00:00Z" },
    { dateTo: "2099-01-02T00:00:00" },
    { minPrice: "-0.01" },
    { maxPrice: "0.001" },
    { maxPrice: "10000000000.00" },
  ];
  for (const query of invalidQueries) {
    const response = await getEvents(searchPath).query(query);

    expect(response.status).toBe(400);
  }
});

it("match backslashes literally and allow search without filters", async () => {
  const match = await seedEvent({ name: randomUUID() + "\\" });
  const literal = await getEvents(searchPath).query({ name: match.name });
  const search = await getEvents(searchPath);
  const listing = await getEvents(listPath);

  expect(literal.status).toBe(200);
  expect(literal.body.map((event: { id: string }) => event.id)).toEqual([match.id]);
  expect(search.status).toBe(200);
  expect(search.body).toEqual(listing.body);
  expect(search.body).toContainEqual(expect.objectContaining({ id: match.id }));
});

it("rejects a malformed price even when both bounds are supplied", async () => {
  const response = await getEvents(searchPath).query({ minPrice: "invalid", maxPrice: "25.00" });

  expect(response.status).toBe(400);
});
