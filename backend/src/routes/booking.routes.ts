import express, { Router, type ErrorRequestHandler } from "express";
import { respondToJsonParserError } from "../middleware/json-parser-error.js";
import { cancelBookingRequest, myBookings } from "../controllers/booking.controller.js";
import { BookingNotFoundError } from "../exceptions/booking-not-found.error.js";
import { EventConflictError } from "../exceptions/event-conflict.error.js";
import { authenticate } from "../middleware/authentication.middleware.js";

export const bookingRouter = Router();

bookingRouter.get("/me", authenticate, myBookings);
bookingRouter.post("/:id/cancel", authenticate, express.json(), cancelBookingRequest);

const handleBookingError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof BookingNotFoundError) {
    res.status(404).json({ error: error.message });
    return;
  }
  if (error instanceof EventConflictError) {
    res.status(409).json({ error: error.message });
    return;
  }
  if (error instanceof URIError) {
    res.status(400).json({ error: "Invalid cancellation request." });
    return;
  }

  if (respondToJsonParserError(error, res, "Invalid cancellation request.")) return;

  res.status(500).json({ error: "Internal server error." });
};

bookingRouter.use(handleBookingError);
