import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { signAccessToken } from "../src/utils/jwt.js";

vi.hoisted(() => {
  delete process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS;
  delete process.env.AUTH_REGISTER_RATE_LIMIT;
  delete process.env.AUTH_LOGIN_RATE_LIMIT;
  process.env.TRUSTED_PROXY_CIDRS = "127.0.0.1/32,::1/128";
});

const registerPath = "/api/auth/register";
const loginPath = "/api/auth/login";

describe("JSON parser errors", () => {
  const id = randomUUID();

  it.each([
    ["post", registerPath],
    ["post", loginPath],
    ["post", "/api/events"],
    ["put", "/api/events/" + id],
    ["post", "/api/events/" + id + "/book"],
    ["post", "/api/events/" + id + "/add-seats"],
    ["post", "/api/bookings/" + id + "/cancel"],
  ] as const)("rejects unsupported JSON charset and encoding for %s %s", async (method, path) => {
    const token = signAccessToken({ id: randomUUID(), role: "ADMIN" });
    const charset = await request(app)[method](path)
      .set("Authorization", "Bearer " + token)
      .set("Content-Type", "application/json; charset=iso-8859-1")
      .send("{}");
    const encoding = await request(app)[method](path)
      .set("Authorization", "Bearer " + token)
      .set("Content-Encoding", "unsupported")
      .type("json")
      .send("{}");

    for (const response of [charset, encoding]) {
      expect(response.status).toBe(415);
      expect(response.body).toEqual({ error: "Unsupported JSON charset or encoding." });
    }
  });

  it("preserves existing malformed and oversized registration responses", async () => {
    const malformed = await request(app).post(registerPath).type("json").send("{");
    const oversized = await request(app).post(registerPath).send({ name: "x".repeat(110_000) });
    expect(malformed.status).toBe(400);
    expect(malformed.body).toEqual({ error: "Request body must be valid JSON." });
    expect(oversized.status).toBe(400);
    expect(oversized.body).toEqual({ error: "Request body is too large." });
  });
});

it("challenges missing credentials, invalid headers and invalid tokens on protected routes", async () => {
  const responses = await Promise.all([
    request(app).get("/api/events"),
    request(app).get("/api/events/search").set("Authorization", "Basic abc123"),
    request(app).get("/api/bookings/me").set("Authorization", "Bearer invalid"),
  ]);
  for (const response of responses) {
    expect(response.status).toBe(401);
    expect(response.headers["www-authenticate"]).toBe("Bearer");
  }
});

function authAttempt(path: string, forwardedFor: string) {
  return request(app).post(path).set("X-Forwarded-For", forwardedFor).send({});
}

describe("public authentication request limits", () => {
  it("limits registration and login independently per client and resets the window", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const client = "198.51.100.11";
      for (let i = 0; i < 5; i++) expect((await authAttempt(registerPath, client)).status).toBe(400);

      const blocked = await authAttempt(registerPath, client);
      expect(blocked.status).toBe(429);
      expect(blocked.body).toEqual({ error: "Too many requests. Try again later." });
      expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);

      for (let i = 0; i < 10; i++) expect((await authAttempt(loginPath, client)).status).toBe(400);
      expect((await authAttempt(loginPath, client)).status).toBe(429);
      expect((await authAttempt(registerPath, "198.51.100.12")).status).toBe(400);
      expect((await request(app).get("/api/health")).status).toBe(200);

      vi.advanceTimersByTime(15 * 60 * 1000);
      expect((await authAttempt(registerPath, client)).status).toBe(400);
      expect((await authAttempt(loginPath, client)).status).toBe(400);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores claimed client IPs beyond the first untrusted hop", async () => {
    for (let i = 1; i <= 5; i++) {
      expect((await authAttempt(registerPath, "192.0.2." + i + ", 203.0.113.22")).status).toBe(400);
    }
    expect((await authAttempt(registerPath, "192.0.2.99, 203.0.113.22")).status).toBe(429);
  });
});
