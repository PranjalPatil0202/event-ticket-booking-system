import express, { Router, type ErrorRequestHandler } from "express";
import { book } from "../controllers/booking.controller.js";
import { EventConflictError } from "../exceptions/event-conflict.error.js";
import { addSeats, create, list, remove, search, update } from "../controllers/event.controller.js";
import { DuplicateEventCodeError } from "../exceptions/duplicate-event-code.error.js";
import { EventNotFoundError } from "../exceptions/event-not-found.error.js";
import { InvalidEventDateError } from "../exceptions/invalid-event-date.error.js";
import { authenticate } from "../middleware/authentication.middleware.js";
import { requireRole } from "../middleware/authorization.middleware.js";

export const eventRouter = Router();

eventRouter.post("/", authenticate, requireRole("ADMIN"), express.json(), create);
eventRouter.get("/", authenticate, list);
eventRouter.get("/search", authenticate, search);
eventRouter.put("/:id", authenticate, requireRole("ADMIN"), express.json(), update);
eventRouter.delete("/:id", authenticate, requireRole("ADMIN"), remove);
eventRouter.post("/:id/book", authenticate, express.json(), book);
eventRouter.post("/:id/add-seats", authenticate, requireRole("ADMIN"), express.json(), addSeats);

const handleEventError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof EventConflictError) {
    res.status(409).json({ error: error.message });
    return;
  }

  if (error instanceof EventNotFoundError) {
    res.status(404).json({ error: error.message });
    return;
  }

  if (error instanceof URIError) {
    res.status(400).json({ error: "Invalid event ID." });
    return;
  }

  if (error instanceof DuplicateEventCodeError) {
    res.status(409).json({ error: error.message });
    return;
  }

  if (error instanceof InvalidEventDateError) {
    res.status(400).json({ error: error.message });
    return;
  }

  if (error instanceof Error && "type" in error) {
    if (error.type === "entity.parse.failed") {
      res.status(400).json({ error: "Request body must be valid JSON." });
      return;
    }
    if (error.type === "entity.too.large") {
      res.status(400).json({ error: "Request body is too large." });
      return;
    }
  }

  res.status(500).json({ error: "Internal server error." });
};

eventRouter.use(handleEventError);
