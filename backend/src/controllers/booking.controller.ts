import { idempotencyKeySchema } from "../validators/mutation-headers.js";
import { rejectAuthentication } from "../middleware/authentication.middleware.js";
import type { RequestHandler } from "express";
import { serializeEvent } from "../serializers/event.serializer.js";
import { bookEvent, cancelBooking, listUserBookings } from "../services/booking.service.js";
import { bookingIdSchema, bookingRequestSchema, cancelBookingSchema, myBookingsQuerySchema } from "../validators/booking.validator.js";
import { eventIdSchema } from "../validators/event.validator.js";

export const book: RequestHandler = async (req, res) => {
  if (!req.auth) {
    rejectAuthentication(res);
    return;
  }

  const id = eventIdSchema.safeParse(req.params.id);
  const body = bookingRequestSchema.safeParse(req.body);
  if (!id.success || !body.success) {
    res.status(400).json({ error: "Invalid booking request." });
    return;
  }

  const key = idempotencyKeySchema.safeParse(req.get("Idempotency-Key"));
  if (!key.success) {
    res.status(400).json({ error: "Invalid Idempotency-Key." });
    return;
  }

  res.status(201).json(await bookEvent(id.data, req.auth.userId, body.data.tickets, key.data));
};

function serializeBooking<T extends { totalPrice: { toFixed(places: number): string } }>(booking: T) {
  return { ...booking, totalPrice: booking.totalPrice.toFixed(2) };
}

export const myBookings: RequestHandler = async (req, res) => {
  if (!req.auth) {
    rejectAuthentication(res);
    return;
  }

  if (!myBookingsQuerySchema.safeParse(req.query).success) {
    res.status(400).json({ error: "Invalid bookings query." });
    return;
  }

  const bookings = await listUserBookings(req.auth.userId);
  res.json(bookings.map(({ event, ...booking }) => ({
    ...serializeBooking(booking),
    event: serializeEvent(event),
  })));
};

export const cancelBookingRequest: RequestHandler = async (req, res) => {
  if (!req.auth) {
    rejectAuthentication(res);
    return;
  }

  const id = bookingIdSchema.safeParse(req.params.id);
  const hasBody = Number(req.headers["content-length"] ?? 0) > 0 ||
    req.headers["transfer-encoding"] !== undefined;
  const unparsedBody = hasBody && req.body === undefined;
  if (!id.success || unparsedBody || !cancelBookingSchema.safeParse(req.body).success) {
    res.status(400).json({ error: "Invalid cancellation request." });
    return;
  }

  const booking = await cancelBooking(id.data, req.auth.userId);
  res.status(200).json(serializeBooking(booking));
};
