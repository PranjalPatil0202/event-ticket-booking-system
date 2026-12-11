import { randomUUID } from "node:crypto";
import { compare } from "bcryptjs";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";

const registerPath = "/api/auth/register";

const testEmails = new Set<string>();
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

afterEach(async () => {
  if (!testDatabaseVerified || testEmails.size === 0) return;

  await prisma.user.deleteMany({
    where: { email: { in: [...testEmails] } },
  });
  testEmails.clear();
});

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

    const response = await request(app).post(registerPath).send(details);

    expect(response.status).toBe(201);
  });

  it("returns the registered user's id, name, email and role", async () => {
    const details = registrationDetails();

    const response = await request(app).post(registerPath).send(details);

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

    const response = await request(app).post(registerPath).send(details);

    expect(response.status).toBe(201);
    expect(response.body).not.toHaveProperty("password");
    expect(response.body).not.toHaveProperty("passwordHash");
    expect(response.text).not.toContain(details.password);
  });

  it("returns 409 when the email is already registered", async () => {
    const details = registrationDetails();
    const firstResponse = await request(app).post(registerPath).send(details);
    expect(firstResponse.status).toBe(201);

    const response = await request(app).post(registerPath).send(details);

    expect(response.status).toBe(409);
  });

  it.each([
    ["name", { name: undefined }],
    ["email", { email: undefined }],
    ["password", { password: undefined }],
  ])("returns 400 when %s is missing", async (_field, missingField) => {
    const details = { ...registrationDetails(), ...missingField };

    const response = await request(app).post(registerPath).send(details);

    expect(response.status).toBe(400);
  });

  it("returns 400 for an invalid email address", async () => {
    const details = {
      ...registrationDetails(),
      email: registrationEmail(""),
    };

    const response = await request(app).post(registerPath).send(details);

    expect(response.status).toBe(400);
  });

  it("returns 400 for a password shorter than eight characters", async () => {
    const details = { ...registrationDetails(), password: "Abcd123" };

    const response = await request(app).post(registerPath).send(details);

    expect(response.status).toBe(400);
  });

  it("returns 400 when the requested role is ADMIN", async () => {
    const details = { ...registrationDetails(), role: "ADMIN" };

    const response = await request(app).post(registerPath).send(details);

    expect(response.status).toBe(400);
  });
});

describe("POST /api/auth/register persistence", () => {
  it("persists the registered user in PostgreSQL", async () => {
    const details = registrationDetails();

    const response = await request(app).post(registerPath).send(details);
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

    const response = await request(app).post(registerPath).send(details);
    const user = await prisma.user.findUnique({ where: { email: details.email } });

    expect(response.status).toBe(201);
    if (!user) throw new Error("Registered user was not persisted");
    expect(user.passwordHash).not.toBe(details.password);
    expect(await compare(details.password, user.passwordHash)).toBe(true);
  });

  it("persists USER as the public registration role", async () => {
    const details = registrationDetails();

    const response = await request(app).post(registerPath).send(details);
    const user = await prisma.user.findUnique({ where: { email: details.email } });

    expect(response.status).toBe(201);
    expect(user?.role).toBe("USER");
  });

  it("keeps exactly one user after a duplicate registration attempt", async () => {
    const details = registrationDetails();

    const firstResponse = await request(app).post(registerPath).send(details);
    const duplicateResponse = await request(app).post(registerPath).send(details);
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

    const response = await request(app).post(registerPath).send(input);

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

    const response = await request(app).post(registerPath).send(details);

    expect(response.status).toBe(400);
  });

  it("rejects a caller-supplied USER role", async () => {
    const details = { ...registrationDetails(), role: "USER" };

    const response = await request(app).post(registerPath).send(details);

    expect(response.status).toBe(400);
  });

  it("accepts a 72-byte multibyte password and rejects a 73-byte password", async () => {
    const boundary = "\u00e9".repeat(36);
    const accepted = { ...registrationDetails(), password: boundary };
    const rejected = { ...registrationDetails(), password: boundary + "a" };
    expect(Buffer.byteLength(accepted.password, "utf8")).toBe(72);
    expect(Buffer.byteLength(rejected.password, "utf8")).toBe(73);

    const acceptedResponse = await request(app).post(registerPath).send(accepted);
    const rejectedResponse = await request(app).post(registerPath).send(rejected);

    expect(acceptedResponse.status).toBe(201);
    expect(rejectedResponse.status).toBe(400);
  });

  it("persists one user when concurrent requests submit the same normalized email", async () => {
    const details = registrationDetails();
    const duplicate = { ...details, email: details.email.toUpperCase() };

    const responses = await Promise.all([
      request(app).post(registerPath).send(details),
      request(app).post(registerPath).send(duplicate),
    ]);
    const count = await prisma.user.count({ where: { email: details.email } });

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(count).toBe(1);
  });

  it("returns a safe JSON error for a malformed request body", async () => {
    const malformedJson = "{";

    const response = await request(app)
      .post(registerPath)
      .set("Content-Type", "application/json")
      .send(malformedJson);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Request body must be valid JSON." });
  });
});
