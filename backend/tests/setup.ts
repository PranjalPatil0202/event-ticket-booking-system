import dotenv from "dotenv";

dotenv.config({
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