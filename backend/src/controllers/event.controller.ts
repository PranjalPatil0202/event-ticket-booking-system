import { rejectAuthentication } from "../middleware/authentication.middleware.js";
import { eventVersionSchema, idempotencyKeySchema } from "../validators/mutation-headers.js";
import type { RequestHandler } from "express";
import { serializeEvent } from "../serializers/event.serializer.js";
import { addEventSeats, createEvent, deleteEvent, listUpcomingEvents, updateEvent } from "../services/event.service.js";
import { addSeatsSchema, eventWriteSchema, eventIdSchema, eventListingSchema, eventSearchSchema } from "../validators/event.validator.js";

export const create: RequestHandler = async (req, res) => {
  const input = eventWriteSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? "Invalid event input." });
    return;
  }

  const event = await createEvent(input.data);
  res.status(201).json(serializeEvent(event));
};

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

  const input = eventWriteSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? "Invalid event input." });
    return;
  }

  const version = eventVersionSchema.safeParse(req.get("If-Match"));
  if (!version.success) {
    res.status(400).json({ error: "If-Match must be a quoted event version." });
    return;
  }

  const event = await updateEvent(id.data, input.data, version.data);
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

export const addSeats: RequestHandler = async (req, res) => {
  if (!req.auth) {
    rejectAuthentication(res);
    return;
  }
  const id = eventIdSchema.safeParse(req.params.id);
  const input = addSeatsSchema.safeParse(req.body);
  if (!id.success || !input.success) {
    res.status(400).json({ error: "Invalid seat addition request." });
    return;
  }

  const key = idempotencyKeySchema.safeParse(req.get("Idempotency-Key"));
  if (!key.success) {
    res.status(400).json({ error: "Invalid Idempotency-Key." });
    return;
  }

  res.json(await addEventSeats(id.data, input.data.seats, req.auth.userId, key.data));
};
