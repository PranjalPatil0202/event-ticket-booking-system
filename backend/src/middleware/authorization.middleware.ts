import type { RequestHandler } from "express";
import type { Role } from "../generated/prisma/enums.js";

export function requireRole(_requiredRole: Role): RequestHandler {
  return (_req, _res, next) => {
    next();
  };
}
