import { randomUUID } from "node:crypto";
import bcrypt, { hash } from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import type { Role } from "../src/generated/prisma/enums.js";

const loginPath = "/api/auth/login";
const password = "login-fixture-password";
const bcryptBoundary = "\u00e9".repeat(36);
const fixtureEmails = new Set<string>();
let testDatabaseVerified = false;

async function createUser(role: Role, plaintext = password) {
  const email = `login-${randomUUID()}@example.com`;
  fixtureEmails.add(email);

  return prisma.user.create({
    data: {
      name: "Login Fixture",
      email,
      passwordHash: await hash(plaintext, 4),
      role,
    },
  });
}

function verifyToken(token: unknown) {
  if (typeof token !== "string") throw new Error("Expected a signed JWT");
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Expected a JWT secret from .env.test");

  const claims = jwt.verify(token, secret, { algorithms: ["HS256"] });
  if (typeof claims === "string") throw new Error("Expected JWT claims");
  return claims;
}

let user: Awaited<ReturnType<typeof createUser>>;
let admin: Awaited<ReturnType<typeof createUser>>;
let boundaryUser: Awaited<ReturnType<typeof createUser>>;

beforeAll(async () => {
  const [database] = await prisma.$queryRaw<{ name: string }[]>`
    SELECT current_database() AS name
  `;
  if (database?.name !== "event_ticket_booking_test") {
    throw new Error("Login fixtures require the dedicated test database");
  }
  testDatabaseVerified = true;

  user = await createUser("USER");
  admin = await createUser("ADMIN");
  boundaryUser = await createUser("USER", bcryptBoundary);
});

afterAll(async () => {
  try {
    if (testDatabaseVerified && fixtureEmails.size > 0) {
      const where = { email: { in: [...fixtureEmails] } };
      await prisma.user.deleteMany({ where });
      expect(await prisma.user.count({ where })).toBe(0);
    }
  } finally {
    await prisma.$disconnect();
  }
});

describe("POST /api/auth/login", () => {
  it("returns 200 for valid credentials", async () => {
    const response = await request(app).post(loginPath).send({ email: user.email, password });

    expect(response.status).toBe(200);
  });

  it("returns a JWT with a signature verifiable using HS256 and the test secret", async () => {
    const response = await request(app).post(loginPath).send({ email: user.email, password });

    expect(response.status).toBe(200);
    expect(() => verifyToken(response.body.token)).not.toThrow();
  });

  it("includes the persisted user ID and role in the JWT without credentials", async () => {
    const response = await request(app).post(loginPath).send({ email: user.email, password });

    expect(response.status).toBe(200);
    const claims = verifyToken(response.body.token);
    expect(claims).toMatchObject({ sub: user.id, role: user.role });
    expect(claims).not.toHaveProperty("password");
    expect(claims).not.toHaveProperty("passwordHash");
    expect(JSON.stringify(claims)).not.toContain(password);
    expect(JSON.stringify(claims)).not.toContain(user.passwordHash);
  });

  it("sets JWT expiration 3600 seconds after issuance", async () => {
    const response = await request(app).post(loginPath).send({ email: user.email, password });

    expect(response.status).toBe(200);
    const { iat, exp } = verifyToken(response.body.token);
    if (typeof iat !== "number" || typeof exp !== "number") {
      throw new Error("Expected numeric iat and exp claims");
    }
    expect(exp - iat).toBe(3600);
  });

  it("returns only the safe user fields and a token on success", async () => {
    const response = await request(app).post(loginPath).send({ email: user.email, password });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      token: expect.any(String),
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
    expect(response.text).not.toContain(password);
    expect(response.text).not.toContain(user.passwordHash);
  });

  it("returns 401 for an incorrect password", async () => {
    const response = await request(app).post(loginPath).send({
      email: user.email,
      password: "incorrect-password",
    });

    expect(response.status).toBe(401);
  });

  it("returns the same generic 401 error for an unregistered email and a wrong password", async () => {
    const unknownEmail = `login-${randomUUID()}@example.com`;

    const unknown = await request(app).post(loginPath).send({ email: unknownEmail, password });
    const wrong = await request(app).post(loginPath).send({
      email: user.email,
      password: "incorrect-password",
    });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual({ error: "Invalid email or password." });
    expect(unknown.body).toEqual(wrong.body);
  });

  it.each(["email", "password"] as const)("returns 400 when %s is missing", async (field) => {
    const credentials = { email: user.email, password, [field]: undefined };

    const response = await request(app).post(loginPath).send(credentials);

    expect(response.status).toBe(400);
  });

  it("returns 400 for an invalid email address", async () => {
    const response = await request(app).post(loginPath).send({ email: "invalid-email", password });

    expect(response.status).toBe(400);
  });

  it("returns 400 for an empty password", async () => {
    const response = await request(app).post(loginPath).send({ email: user.email, password: "" });

    expect(response.status).toBe(400);
  });

  it("allows login with an uppercase email and surrounding whitespace", async () => {
    const email = "  " + user.email.toUpperCase() + "  ";

    const response = await request(app).post(loginPath).send({ email, password });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(user.email);
  });

  it("allows an existing administrator to log in with the persisted ADMIN role", async () => {
    const response = await request(app).post(loginPath).send({ email: admin.email, password });

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe("ADMIN");
    expect(verifyToken(response.body.token)).toMatchObject({ sub: admin.id, role: "ADMIN" });
  });

  it("rejects a caller-supplied role", async () => {
    const response = await request(app).post(loginPath).send({
      email: user.email,
      password,
      role: "ADMIN",
    });

    expect(response.status).toBe(400);
  });

  it("rejects a 73-byte password sharing the valid password's 72-byte prefix", async () => {
    const oversizedPassword = bcryptBoundary + "a";
    expect(Buffer.byteLength(bcryptBoundary, "utf8")).toBe(72);
    expect(Buffer.byteLength(oversizedPassword, "utf8")).toBe(73);

    const response = await request(app).post(loginPath).send({
      email: boundaryUser.email,
      password: oversizedPassword,
    });

    expect(response.status).toBe(400);
  });
});

describe("login validation and security", () => {
  it("rejects unexpected fields", async () => {
    const response = await request(app).post(loginPath).send({
      email: user.email,
      password,
      unexpected: true,
    });

    expect(response.status).toBe(400);
  });

  it("accepts the 72-byte password for its registered user", async () => {
    const response = await request(app).post(loginPath).send({
      email: boundaryUser.email,
      password: bcryptBoundary,
    });

    expect(response.status).toBe(200);
  });

  it.each([
    ["a missing JWT secret", "JWT_SECRET", undefined],
    ["a short JWT secret", "JWT_SECRET", "short-test-value"],
    ["an invalid token lifetime", "JWT_EXPIRES_IN", "2h"],
  ] as const)("fails closed with %s", async (_scenario, key, value) => {
    vi.stubEnv(key, value);
    try {
      const response = await request(app).post(loginPath).send({ email: user.email, password });

      expect(response.status).toBe(500);
      expect(response.body).toEqual({ error: "Internal server error." });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("performs a bcrypt comparison at the registration work factor for an unknown email", async () => {
    const compare = vi.spyOn(bcrypt, "compare");
    const email = `login-${randomUUID()}@example.com`;

    try {
      const response = await request(app).post(loginPath).send({ email, password });

      expect(response.status).toBe(401);
      expect(compare).toHaveBeenCalledExactlyOnceWith(password, expect.any(String));
      const [, dummyHash] = compare.mock.calls[0]!;
      expect(bcrypt.getRounds(dummyHash)).toBe(12);
    } finally {
      compare.mockRestore();
    }
  });
});
