import { Router } from "express";
import { authenticate } from "../middleware/authentication.middleware.js";

export const eventRouter = Router();

eventRouter.post("/", authenticate, (_req, res) => {
  res.sendStatus(501);
});
