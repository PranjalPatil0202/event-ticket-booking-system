import dotenv from "dotenv";

const { parsed } = dotenv.config({
  path: ".env.test",
  override: true
});

const databaseUrl = process.env.DATABASE_URL;

if (
  !databaseUrl ||
  new URL(databaseUrl).pathname !== "/event_ticket_booking_test"
) {
  throw new Error("Tests must use the dedicated test database");
}

if (!parsed?.JWT_SECRET || Buffer.byteLength(parsed.JWT_SECRET, "utf8") < 32) {
  throw new Error("Tests require a JWT secret of at least 32 bytes in .env.test");
}
if (parsed.JWT_EXPIRES_IN !== "1h") {
  throw new Error("Tests require a one-hour JWT expiration in .env.test");
}
