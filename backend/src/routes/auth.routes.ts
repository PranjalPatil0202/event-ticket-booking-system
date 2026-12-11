import express, { Router, type ErrorRequestHandler } from "express";
import { login, register } from "../controllers/auth.controller.js";
import { DuplicateEmailError } from "../exceptions/duplicate-email.error.js";
import { InvalidCredentialsError } from "../exceptions/invalid-credentials.error.js";

export const authRouter = Router();

authRouter.post("/register", express.json(), register);
authRouter.post("/login", express.json(), login);

const handleAuthError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof DuplicateEmailError) {
    res.status(409).json({ error: error.message });
    return;
  }

  if (error instanceof InvalidCredentialsError) {
    res.status(401).json({ error: error.message });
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

authRouter.use(handleAuthError);
