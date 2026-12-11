import type { RequestHandler } from "express";
import { verifyAccessToken } from "../utils/jwt.js";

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

  try {
    verifyAccessToken(token);
  } catch {
    res.status(401).json({ error: "Invalid authentication token." });
    return;
  }

  next();
};
