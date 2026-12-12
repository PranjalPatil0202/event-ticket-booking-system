import { randomUUID } from "node:crypto";
import { compare } from "bcryptjs";
import express from "express";
import request, { type Response } from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";

const registerPath = "/api/auth/register";

const testEmails = new Set<string>();
const pendingRegistrations = new Set<Promise<Response>>();
let testDatabaseVerified = false;

beforeAll(async () => {
  const [database] = await prisma.$queryRaw<{ name: string }[]>`
    SELECT current_database() AS name
  `;
  if (database?.name !== "event_ticket_booking_test") {
    throw new Error("Registration tests must connect to the dedicated test database");
  }
  testDatabaseVerified = true;
});

afterEach(cleanupRegistrationFixtures);

async function cleanupRegistrationFixtures() {
  while (pendingRegistrations.size > 0) {
    await Promise.allSettled(pendingRegistrations);
  }
  if (!testDatabaseVerified || testEmails.size === 0) return;

  const where = { email: { in: [...testEmails] } };
  await prisma.user.deleteMany({ where });
  expect(await prisma.user.count({ where })).toBe(0);
  testEmails.clear();
}

afterAll(async () => {
  await prisma.$disconnect();
});

function registrationEmail(domain = "@example.com") {
  const email = `attendee-${randomUUID()}${domain}`;
  testEmails.add(email);
  return email;
}

function registrationDetails() {
  return {
    name: "Test Attendee",
    email: registrationEmail(),
    password: "test-password",
  };
}

describe("POST /api/auth/register", () => {
  it("returns 201 for valid registration details", async () => {
    const details = registrationDetails();

    const response = await sendRegistration(details);

    expect(response.status).toBe(201);
  });

  it("returns the registered user's id, name, email and role", async () => {
    const details = registrationDetails();

    const response = await sendRegistration(details);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      id: expect.anything(),
      name: details.name,
      email: details.email,
      role: "USER",
    });
  });

  it("omits the password and password hash from the response", async () => {
    const details = registrationDetails();

    const response = await sendRegistration(details);

    expect(response.status).toBe(201);
    expect(response.body).not.toHaveProperty("password");
    expect(response.body).not.toHaveProperty("passwordHash");
    expect(response.text).not.toContain(details.password);
  });

  it("returns 409 when the email is already registered", async () => {
    const details = registrationDetails();
    const firstResponse = await sendRegistration(details);
    expect(firstResponse.status).toBe(201);

    const response = await sendRegistration(details);

    expect(response.status).toBe(409);
  });

  it.each([
    ["name", { name: undefined }],
    ["email", { email: undefined }],
    ["password", { password: undefined }],
  ])("returns 400 when %s is missing", async (_field, missingField) => {
    const details = { ...registrationDetails(), ...missingField };

    const response = await sendRegistration(details);

    expect(response.status).toBe(400);
  });

  it("returns 400 for an invalid email address", async () => {
    const details = {
      ...registrationDetails(),
      email: registrationEmail(""),
    };

    const response = await sendRegistration(details);

    expect(response.status).toBe(400);
  });

  it("returns 400 for a password shorter than eight characters", async () => {
    const details = { ...registrationDetails(), password: "Abcd123" };

    const response = await sendRegistration(details);

    expect(response.status).toBe(400);
  });

  it("returns 400 when the requested role is ADMIN", async () => {
    const details = { ...registrationDetails(), role: "ADMIN" };

    const response = await sendRegistration(details);

    expect(response.status).toBe(400);
  });
});

describe("POST /api/auth/register persistence", () => {
  it("persists the registered user in PostgreSQL", async () => {
    const details = registrationDetails();

    const response = await sendRegistration(details);
    const user = await prisma.user.findUnique({ where: { email: details.email } });

    expect(response.status).toBe(201);
    expect(user).toMatchObject({
      id: response.body.id,
      name: details.name,
      email: details.email,
    });
  });

  it("stores a bcrypt hash that verifies the submitted password", async () => {
    const details = registrationDetails();

    const response = await sendRegistration(details);
    const user = await prisma.user.findUnique({ where: { email: details.email } });

    expect(response.status).toBe(201);
    if (!user) throw new Error("Registered user was not persisted");
    expect(user.passwordHash).not.toBe(details.password);
    expect(await compare(details.password, user.passwordHash)).toBe(true);
  });

  it("persists USER as the public registration role", async () => {
    const details = registrationDetails();

    const response = await sendRegistration(details);
    const user = await prisma.user.findUnique({ where: { email: details.email } });

    expect(response.status).toBe(201);
    expect(user?.role).toBe("USER");
  });

  it("keeps exactly one user after a duplicate registration attempt", async () => {
    const details = registrationDetails();

    const firstResponse = await sendRegistration(details);
    const duplicateResponse = await sendRegistration(details);
    const count = await prisma.user.count({ where: { email: details.email } });

    expect(firstResponse.status).toBe(201);
    expect(duplicateResponse.status).toBe(409);
    expect(count).toBe(1);
  });
});

describe("POST /api/auth/register regression cases", () => {
  it("trims the name, normalizes the email and returns only public fields", async () => {
    const details = registrationDetails();
    const input = {
      ...details,
      name: "  " + details.name + "  ",
      email: "  " + details.email.toUpperCase() + "  ",
    };

    const response = await sendRegistration(input);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.anything(),
      name: details.name,
      email: details.email,
      role: "USER",
    });
  });

  it("rejects a whitespace-only name", async () => {
    const details = { ...registrationDetails(), name: "   " };

    const response = await sendRegistration(details);

    expect(response.status).toBe(400);
  });

  it("rejects a caller-supplied USER role", async () => {
    const details = { ...registrationDetails(), role: "USER" };

    const response = await sendRegistration(details);

    expect(response.status).toBe(400);
  });

  it("accepts a 72-byte multibyte password and rejects a 73-byte password", async () => {
    const boundary = "\u00e9".repeat(36);
    const accepted = { ...registrationDetails(), password: boundary };
    const rejected = { ...registrationDetails(), password: boundary + "a" };
    expect(Buffer.byteLength(accepted.password, "utf8")).toBe(72);
    expect(Buffer.byteLength(rejected.password, "utf8")).toBe(73);

    const acceptedResponse = await sendRegistration(accepted);
    const rejectedResponse = await sendRegistration(rejected);

    expect(acceptedResponse.status).toBe(201);
    expect(rejectedResponse.status).toBe(400);
  });

  it("persists one user when concurrent requests submit the same normalized email", async () => {
    const details = registrationDetails();
    const duplicate = { ...details, email: details.email.toUpperCase() };

    const responses = await Promise.all([
      sendRegistration(details),
      sendRegistration(duplicate),
    ]);
    const count = await prisma.user.count({ where: { email: details.email } });

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(count).toBe(1);
  });

  it("returns a safe JSON error for a malformed request body", async () => {
    const malformedJson = "{";

    const response = await sendRegistration(malformedJson);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Request body must be valid JSON." });
  });
});

function sendRegistration(body: object | string, target = app) {
  const response = request(target).post(registerPath).type("json").send(body).then((result) => result);
  pendingRegistrations.add(response);
  const forget = () => { pendingRegistrations.delete(response); };
  void response.then(forget, forget);
  return response;
}

it("drains an in-flight registration before deleting its fixture", async () => {
  const details = registrationDetails();
  let entered!: () => void;
  let release!: () => void;
  const received = new Promise<void>((resolve) => { entered = resolve; });
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const delayed = express();
  delayed.use(async (_req, _res, next) => {
    entered();
    await blocked;
    next();
  });
  delayed.use(app);

  const deletion = vi.spyOn(prisma.user, "deleteMany");
  try {
    const registration = sendRegistration(details, delayed);
    await received;
    const cleanup = cleanupRegistrationFixtures();
    const deletedWhileBlocked = deletion.mock.calls.length;
    release();
    const [response] = await Promise.all([registration, cleanup]);

    expect(response.status).toBe(201);
    expect(deletedWhileBlocked).toBe(0);
    expect(await prisma.user.count({ where: { email: details.email } })).toBe(0);
  } finally {
    release();
    deletion.mockRestore();
    testEmails.add(details.email);
  }
});
