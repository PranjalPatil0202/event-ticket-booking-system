import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";

const registerPath = "/api/auth/register";

function registrationDetails() {
  return {
    name: "Test Attendee",
    email: `attendee-${randomUUID()}@example.com`,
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
      email: `attendee-${randomUUID()}`,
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
