import type { RequestHandler } from "express";
import { createEvent } from "../services/event.service.js";
import { eventCreationSchema } from "../validators/event.validator.js";

export const create: RequestHandler = async (req, res) => {
  const input = eventCreationSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? "Invalid event input." });
    return;
  }

  const event = await createEvent(input.data);
  res.status(201).json({ ...event, price: event.price.toFixed(2) });
};
