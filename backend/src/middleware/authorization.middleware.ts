import { rejectAuthentication } from "./authentication.middleware.js";
import type { RequestHandler } from "express";
import type { Role } from "../generated/prisma/enums.js";

export function requireRole(requiredRole: Role): RequestHandler {
  return (req, res, next) => {
    if (!req.auth) {
      rejectAuthentication(res);
      return;
    }

    if (req.auth.role !== requiredRole) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }

    next();
  };
}
