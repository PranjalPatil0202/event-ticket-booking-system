import type { RequestHandler } from "express";

export const authenticate: RequestHandler = (req, res, next) => {
  const authorization = req.headers.authorization;
  if (authorization === undefined) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const [scheme, token, extra] = authorization.split(/\s+/);
  if (scheme.toLowerCase() !== "bearer" || !token || extra !== undefined) {
    res.status(401).json({ error: "Invalid authorization header." });
    return;
  }

  next();
};
