import { Router, type ErrorRequestHandler } from "express";
import { myBookings } from "../controllers/booking.controller.js";
import { authenticate } from "../middleware/authentication.middleware.js";

export const bookingRouter = Router();

bookingRouter.get("/me", authenticate, myBookings);

const handleBookingError: ErrorRequestHandler = (_error, _req, res, _next) => {
  res.status(500).json({ error: "Internal server error." });
};

bookingRouter.use(handleBookingError);
