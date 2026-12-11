import type { RequestHandler } from "express";

export const authenticate: RequestHandler = (req, res, next) => {
  if (req.headers.authorization === undefined) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  next();
};
