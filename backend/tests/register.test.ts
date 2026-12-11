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
