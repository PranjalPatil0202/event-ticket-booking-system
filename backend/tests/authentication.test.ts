import express from "express";
import request from "supertest";
import { expect, it } from "vitest";
import { authenticate } from "../src/middleware/authentication.middleware.js";

it("test_user_cannot_access_protected_route_without_token", async () => {
  const app = express();
  app.get("/protected", authenticate, (_req, res) => {
    res.sendStatus(200);
  });

  const response = await request(app).get("/protected");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Authentication required." });
});

it("test_user_cannot_access_protected_route_with_unsupported_authentication_scheme", async () => {
  const app = express();
  app.get("/protected", authenticate, (_req, res) => {
    res.sendStatus(200);
  });

  const response = await request(app)
    .get("/protected")
    .set("Authorization", "Basic abc123");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authorization header." });
});

it("rejects a Bearer header without a token", async () => {
  const app = express();
  app.get("/protected", authenticate, (_req, res) => {
    res.sendStatus(200);
  });

  const response = await request(app).get("/protected").set("Authorization", "Bearer");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authorization header." });
});

it("rejects a Bearer header with additional token values", async () => {
  const app = express();
  app.get("/protected", authenticate, (_req, res) => {
    res.sendStatus(200);
  });

  const response = await request(app)
    .get("/protected")
    .set("Authorization", "Bearer abc123 unexpected");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authorization header." });
});

it("rejects a malformed JWT with a generic authentication error", async () => {
  const app = express();
  app.get("/protected", authenticate, (_req, res) => {
    res.sendStatus(200);
  });

  const response = await request(app)
    .get("/protected")
    .set("Authorization", "Bearer not-a-jwt");

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid authentication token." });
});
