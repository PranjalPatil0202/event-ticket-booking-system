import { Router } from "express";
import { authenticate } from "../middleware/authentication.middleware.js";
import { requireRole } from "../middleware/authorization.middleware.js";

export const eventRouter = Router();

eventRouter.post("/", authenticate, requireRole("ADMIN"), (_req, res) => {
  res.sendStatus(501);
});
