import type { RequestHandler } from "express";
import { createEvent, listUpcomingEvents } from "../services/event.service.js";
import { eventCreationSchema } from "../validators/event.validator.js";

export const create: RequestHandler = async (req, res) => {
  const input = eventCreationSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? "Invalid event input." });
    return;
  }

  const event = await createEvent(input.data);
  res.status(201).json(serializeEvent(event));
};

function serializeEvent<T extends { price: { toFixed(places: number): string } }>(event: T) {
  return { ...event, price: event.price.toFixed(2) };
}

export const list: RequestHandler = async (_req, res) => {
  res.json((await listUpcomingEvents()).map(serializeEvent));
};
