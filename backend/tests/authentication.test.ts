import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { authenticate } from "../src/middleware/authentication.middleware.js";
import { requireRole } from "../src/middleware/authorization.middleware.js";
import { signAccessToken } from "../src/utils/jwt.js";

function createProtectedApp() {
  const app = express();
  app.get("/protected", authenticate, (req, res) => {
    const identity = "auth" in req ? req.auth : undefined;
    res.json({ identity });
  });
  return app;
}

it("test_user_cannot_access_protected_route_without_token", async () => {
  const app = createProtectedApp();

  const response = await request(app).get("/protected");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Authentication required." });
});

it("test_user_cannot_access_protected_route_with_unsupported_authentication_scheme", async () => {
  const app = createProtectedApp();

  const response = await request(app)
    .get("/protected")
    .set("Authorization", "Basic abc123");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authorization header." });
});

it("rejects a Bearer header without a token", async () => {
  const app = createProtectedApp();

  const response = await request(app).get("/protected").set("Authorization", "Bearer");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authorization header." });
});

it("rejects a Bearer header with additional token values", async () => {
  const app = createProtectedApp();

  const response = await request(app)
    .get("/protected")
    .set("Authorization", "Bearer abc123 unexpected");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authorization header." });
});

it("rejects a malformed JWT with a generic authentication error", async () => {
  const app = createProtectedApp();

  const response = await request(app)
    .get("/protected")
    .set("Authorization", "Bearer not-a-jwt");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authentication token." });
});

const userId = "b6c06bd1-528d-41df-af1f-6b5d82bc9081";

function testSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Expected JWT_SECRET from .env.test");
  return secret;
}

function requestWithToken(token: string) {
  return request(createProtectedApp()).get("/protected").set("Authorization", "Bearer " + token);
}

it("rejects a JWT signed with a different secret", async () => {
  const token = jwt.sign({ sub: userId, role: "USER" }, "wrong-secret-for-jwt-tests-only", {
    algorithm: "HS256",
    expiresIn: 3600,
  });

  const response = await requestWithToken(token);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authentication token." });
});

it("rejects an expired JWT", async () => {
  const issuedAt = 1_600_000_000;
  const token = jwt.sign({ sub: userId, role: "USER", iat: issuedAt, exp: issuedAt + 3600 }, testSecret(), {
    algorithm: "HS256",
  });

  const response = await requestWithToken(token);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authentication token." });
});

it("rejects a correctly signed JWT using an unsupported algorithm", async () => {
  const token = jwt.sign({ sub: userId, role: "USER" }, testSecret(), {
    algorithm: "HS384",
    expiresIn: 3600,
  });

  const response = await requestWithToken(token);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authentication token." });
});

it("rejects JWTs with a missing or invalid subject", async () => {
  for (const sub of [undefined, "invalid-user-id"]) {
    const token = jwt.sign({ sub, role: "USER" }, testSecret(), {
      algorithm: "HS256",
      expiresIn: 3600,
    });

    const response = await requestWithToken(token);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Invalid authentication token." });
  }
});

it("rejects JWTs with a missing or unsupported role", async () => {
  for (const role of [undefined, "OWNER"]) {
    const token = jwt.sign({ sub: userId, role }, testSecret(), {
      algorithm: "HS256",
      expiresIn: 3600,
    });

    const response = await requestWithToken(token);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Invalid authentication token." });
  }
});

it("rejects JWTs with missing or invalid issuance and expiration claims", async () => {
  const now = Math.floor(Date.now() / 1000);
  const claims = [
    { iat: now },
    { exp: now + 3600, iat: -1 },
    { exp: now + 3600.5, iat: now },
    { exp: now + 60, iat: now + 60 },
    { exp: now + 3600, iat: now + 300 },
    { exp: now + 3600 },
  ];

  for (const timing of claims) {
    const token = jwt.sign({ sub: userId, role: "USER", ...timing }, testSecret(), {
      algorithm: "HS256",
      noTimestamp: timing.iat === undefined,
    });

    const response = await requestWithToken(token);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Invalid authentication token." });
  }
});

it("passes the verified JWT identity to the protected endpoint", async () => {
  const token = signAccessToken({ id: userId, role: "USER" });
  const response = await request(createProtectedApp())
    .get("/protected")
    .set("Authorization", "Bearer " + token)
    .set("X-User-Id", "someone-else")
    .set("X-Role", "ADMIN");

  expect(response.status).toBe(200);
  expect(response.body.identity).toEqual({ userId, role: "USER" });
});

it("accepts a valid JWT with mixed-case Bearer spelling", async () => {
  const token = signAccessToken({ id: userId, role: "ADMIN" });
  const response = await request(createProtectedApp())
    .get("/protected")
    .set("Authorization", "bEaReR " + token);

  expect(response.status).toBe(200);
  expect(response.body.identity).toEqual({ userId, role: "ADMIN" });
});

it("denies admin authorization when there is no verified request identity", async () => {
  const app = express();
  app.get("/admin", requireRole("ADMIN"), (_req, res) => {
    res.sendStatus(200);
  });

  const response = await request(app).get("/admin").set("X-Role", "ADMIN");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Authentication required." });
});

function createAdminApp() {
  const app = express();
  app.get("/admin", authenticate, requireRole("ADMIN"), (_req, res) => {
    res.sendStatus(200);
  });
  return app;
}

it("denies admin access to an authenticated USER even with a forged role header", async () => {
  const token = signAccessToken({ id: userId, role: "USER" });
  const response = await request(createAdminApp())
    .get("/admin")
    .set("Authorization", "Bearer " + token)
    .set("X-Role", "ADMIN");

  expect(response.status).toBe(403);
  expect(response.body).toEqual({ error: "Forbidden." });
});

it("allows an authenticated ADMIN to reach the admin endpoint", async () => {
  const token = signAccessToken({ id: userId, role: "ADMIN" });
  const response = await request(createAdminApp())
    .get("/admin")
    .set("Authorization", "Bearer " + token);

  expect(response.status).toBe(200);
});

it("rejects a missing token before admin authorization", async () => {
  const response = await request(createAdminApp()).get("/admin");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Authentication required." });
});

it("rejects an invalid token before admin authorization", async () => {
  const response = await request(createAdminApp())
    .get("/admin")
    .set("Authorization", "Bearer not-a-jwt")
    .set("X-Role", "ADMIN");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authentication token." });
});

it("fails closed without exposing JWT configuration errors", async () => {
  const token = signAccessToken({ id: userId, role: "ADMIN" });
  vi.stubEnv("JWT_SECRET", undefined);

  try {
    const response = await request(createAdminApp())
      .get("/admin")
      .set("Authorization", "Bearer " + token);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "Invalid authentication token." });
  } finally {
    vi.unstubAllEnvs();
  }
});

it("rejects a tab in place of a Bearer separator space", async () => {
  const token = signAccessToken({ id: userId, role: "USER" });
  const response = await request(createProtectedApp())
    .get("/protected")
    .set("Authorization", "Bearer\t" + token);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authorization header." });
});

it("rejects multiple Authorization fields even when one JWT is valid", async () => {
  const token = signAccessToken({ id: userId, role: "USER" });
  const response = await request(createProtectedApp())
    .get("/protected")
    .set({ Authorization: ["Bearer " + token, "Bearer another-token"] });

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authorization header." });
});
