import express, { Router, type ErrorRequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import type { readHttpConfig } from "../config/http.js";
import { respondToJsonParserError } from "../middleware/json-parser-error.js";
import { login, register } from "../controllers/auth.controller.js";
import { DuplicateEmailError } from "../exceptions/duplicate-email.error.js";
import { InvalidCredentialsError } from "../exceptions/invalid-credentials.error.js";

const handleAuthError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof DuplicateEmailError) {
    res.status(409).json({ error: error.message });
    return;
  }

  if (error instanceof InvalidCredentialsError) {
    res.status(401).json({ error: error.message });
    return;
  }

  if (respondToJsonParserError(error, res)) return;

  res.status(500).json({ error: "Internal server error." });
};

export function createAuthRouter({ authWindowMs, registerLimit, loginLimit }: ReturnType<typeof readHttpConfig>) {
  const router = Router();
  const limiter = (limit: number) => rateLimit({
    windowMs: authWindowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // Forwarded addresses are used only when Express trusts the sending proxy.
    validate: { xForwardedForHeader: false },
    message: { error: "Too many requests. Try again later." },
  });

  router.post("/register", limiter(registerLimit), express.json(), register);
  router.post("/login", limiter(loginLimit), express.json(), login);
  router.use(handleAuthError);
  return router;
}
