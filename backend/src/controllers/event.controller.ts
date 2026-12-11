import type { RequestHandler } from "express";
import { eventCreationSchema } from "../validators/event.validator.js";

export const create: RequestHandler = (req, res) => {
  const input = eventCreationSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? "Invalid event input." });
    return;
  }

  res.sendStatus(501);
};
