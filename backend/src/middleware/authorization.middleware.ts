import type { RequestHandler } from "express";
import type { Role } from "../generated/prisma/enums.js";

export function requireRole(_requiredRole: Role): RequestHandler {
  return (req, res, next) => {
    if (!req.auth) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }

    next();
  };
}
