import { spawnSync } from "node:child_process";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { readHttpConfig } from "../src/config/http.js";

const testUrl = "postgresql://localhost/event_ticket_booking_test";
const testJwtSecret = "a".repeat(32);

function importInChild(path: string, env: NodeJS.ProcessEnv, cwd = process.cwd()) {
  const url = pathToFileURL(resolve(path)).href;
  return spawnSync(process.execPath, [
    "--import", import.meta.resolve("tsx"),
    "--input-type=module", "--eval", "await import(" + JSON.stringify(url) + "); process.exit(0);",
  ], {
    cwd,
    env: {
      ...process.env,
      DATABASE_URL: testUrl,
      JWT_SECRET: testJwtSecret,
      JWT_EXPIRES_IN: "1h",
      DOTENV_CONFIG_PATH: resolve("tests", "no-startup-env"),
      PORT: "0",
      ...env,
    },
    encoding: "utf8",
    timeout: 10_000,
  });
}

it.each([
  [{ DATABASE_URL: "" }, "DATABASE_URL must be a valid PostgreSQL connection URL."],
  [{ DATABASE_URL: "postgresql://user:synthetic-credential@" }, "DATABASE_URL must be a valid PostgreSQL connection URL."],
  [{ JWT_SECRET: "short" }, "JWT_SECRET must contain at least 32 bytes."],
  [{ JWT_EXPIRES_IN: "2h" }, "JWT_EXPIRES_IN must be set to 1h."],
  [{ PORT: "65536" }, "PORT must be an integer from 0 through 65535."],
] as const)("fails startup with invalid configuration %j", (env, message) => {
  const child = importInChild("src/server.ts", env);
  expect(child.error).toBeUndefined();
  expect(child.status).toBe(1);
  expect(child.stderr).toContain(message);
  expect(child.stdout).not.toContain("Server running");
  expect(child.stderr).not.toContain("synthetic-credential");
}, 12_000);

it("starts with valid configuration", () => {
  const child = importInChild("src/server.ts", {});
  expect(child.error).toBeUndefined();
  expect(child.status).toBe(0);
}, 12_000);

it("rejects an inherited database URL when .env.test does not specify one", () => {
  const folder = mkdtempSync(join(tmpdir(), "ticket-booking-env-"));
  const envFile = join(folder, ".env.test");
  try {
    writeFileSync(envFile, "JWT_SECRET=" + testJwtSecret + "\nJWT_EXPIRES_IN=1h\n");
    const child = importInChild("tests/setup.ts", {}, folder);
    expect(child.error).toBeUndefined();
    expect(child.status).toBe(1);
    expect(child.stderr).toContain("Tests must use the dedicated test database");
  } finally {
    unlinkSync(envFile);
    rmdirSync(folder);
  }
}, 12_000);

it("defaults to direct connections and accepts explicit limits and proxy addresses", () => {
  expect(readHttpConfig({})).toEqual({
    authWindowMs: 900_000, registerLimit: 5, loginLimit: 10, trustedProxies: [],
  });
  expect(readHttpConfig({
    AUTH_RATE_LIMIT_WINDOW_SECONDS: "60",
    AUTH_REGISTER_RATE_LIMIT: "3",
    AUTH_LOGIN_RATE_LIMIT: "7",
    TRUSTED_PROXY_CIDRS: "192.0.2.1, 2001:db8::/64",
  })).toEqual({
    authWindowMs: 60_000, registerLimit: 3, loginLimit: 7,
    trustedProxies: ["192.0.2.1", "2001:db8::/64"],
  });

  expect(() => readHttpConfig({ TRUSTED_PROXY_CIDRS: "true" })).toThrow("TRUSTED_PROXY_CIDRS");
  expect(() => readHttpConfig({ AUTH_LOGIN_RATE_LIMIT: "0" })).toThrow("AUTH_LOGIN_RATE_LIMIT");
});
