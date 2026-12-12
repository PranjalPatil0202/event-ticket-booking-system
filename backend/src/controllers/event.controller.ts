import type { RequestHandler } from "express";
import { createEvent, deleteEvent, listUpcomingEvents, updateEvent } from "../services/event.service.js";
import { eventCreationSchema, eventIdSchema, eventListingSchema, eventSearchSchema } from "../validators/event.validator.js";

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

export const list: RequestHandler = async (req, res) => {
  if (!eventListingSchema.safeParse(req.query).success) {
    res.status(400).json({ error: "Invalid event listing query." });
    return;
  }

  res.json((await listUpcomingEvents()).map(serializeEvent));
};

function hasValidQueryEncoding(url: string) {
  const queryStart = url.indexOf("?");
  if (queryStart === -1) return true;

  try {
    return !decodeURIComponent(url.slice(queryStart + 1)).includes("\0");
  } catch {
    return false;
  }
}

export const search: RequestHandler = async (req, res) => {
  const query = eventSearchSchema.safeParse(req.query);
  if (!query.success || !hasValidQueryEncoding(req.originalUrl)) {
    res.status(400).json({ error: "Invalid event search query." });
    return;
  }

  res.json((await listUpcomingEvents(query.data)).map(serializeEvent));
};

export const update: RequestHandler = async (req, res) => {
  const id = eventIdSchema.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "Invalid event ID." });
    return;
  }

  const input = eventCreationSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? "Invalid event input." });
    return;
  }

  const event = await updateEvent(id.data, input.data);
  res.json(serializeEvent(event));
};

export const remove: RequestHandler = async (req, res) => {
  const id = eventIdSchema.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: "Invalid event ID." });
    return;
  }

  await deleteEvent(id.data);
  res.status(204).end();
};
