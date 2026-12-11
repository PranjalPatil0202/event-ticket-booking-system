import type { RequestHandler } from "express";
import { registerUser } from "../services/auth.service.js";
import { registrationSchema } from "../validators/auth.validator.js";

export const register: RequestHandler = async (req, res) => {
  const input = registrationSchema.safeParse(req.body);

  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? "Invalid registration input." });
    return;
  }

  const user = await registerUser(input.data);
  if (!user) {
    res.status(409).json({ error: "Email is already registered." });
    return;
  }

  res.status(201).json(user);
};
