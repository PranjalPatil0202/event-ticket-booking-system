import type { RequestHandler } from "express";

export const authenticate: RequestHandler = (req, res, next) => {
  const authorization = req.headers.authorization;
  if (authorization === undefined) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const [scheme] = authorization.split(/\s+/, 1);
  if (scheme.toLowerCase() !== "bearer") {
    res.status(401).json({ error: "Invalid authorization header." });
    return;
  }

  next();
};
