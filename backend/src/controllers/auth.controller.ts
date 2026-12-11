import type { RequestHandler } from "express";
import { registerUser, verifyCredentials } from "../services/auth.service.js";
import { loginSchema, registrationSchema } from "../validators/auth.validator.js";
import { signAccessToken } from "../utils/jwt.js";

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

export const login: RequestHandler = async (req, res) => {
  const input = loginSchema.safeParse(req.body);

  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? "Invalid login input." });
    return;
  }

  const user = await verifyCredentials(input.data);
  if (!user) {
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }

  const token = signAccessToken(user);
  res.status(200).json({ token, user });
};
