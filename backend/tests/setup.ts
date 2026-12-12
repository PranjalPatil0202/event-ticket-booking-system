import dotenv from "dotenv";
import { parsePostgresUrl } from "../src/config/environment.js";

const { parsed } = dotenv.config({
  path: ".env.test",
  override: true
});

const testDatabase = parsePostgresUrl(parsed?.DATABASE_URL);

if (testDatabase?.pathname !== "/event_ticket_booking_test") {
  throw new Error("Tests must use the dedicated test database");
}

if (!parsed?.JWT_SECRET || Buffer.byteLength(parsed.JWT_SECRET.trim(), "utf8") < 32) {
  throw new Error("Tests require a JWT secret of at least 32 bytes in .env.test");
}
if (parsed.JWT_EXPIRES_IN !== "1h") {
  throw new Error("Tests require a one-hour JWT expiration in .env.test");
}

// Existing integration suites share the loopback address. Limiter tests use production defaults.
process.env.AUTH_REGISTER_RATE_LIMIT = "1000";
process.env.AUTH_LOGIN_RATE_LIMIT = "1000";
delete process.env.AUTH_RATE_LIMIT_WINDOW_SECONDS;
delete process.env.TRUSTED_PROXY_CIDRS;
