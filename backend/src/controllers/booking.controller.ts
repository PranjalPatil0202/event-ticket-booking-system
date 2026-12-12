import type { RequestHandler } from "express";
import { bookEvent } from "../services/booking.service.js";
import { bookingRequestSchema } from "../validators/booking.validator.js";
import { eventIdSchema } from "../validators/event.validator.js";

export const book: RequestHandler = async (req, res) => {
  if (!req.auth) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const id = eventIdSchema.safeParse(req.params.id);
  const body = bookingRequestSchema.safeParse(req.body);
  if (!id.success || !body.success) {
    res.status(400).json({ error: "Invalid booking request." });
    return;
  }

  const booking = await bookEvent(id.data, req.auth.userId, body.data.tickets);
  res.status(201).json({ ...booking, totalPrice: booking.totalPrice.toFixed(2) });
};
