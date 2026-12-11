import type { RequestHandler } from "express";
import type { Role } from "../generated/prisma/enums.js";
import { verifyAccessToken } from "../utils/jwt.js";

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; role: Role };
    }
  }
}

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
    const { sub, role } = verifyAccessToken(token);
    req.auth = { userId: sub, role };
  } catch {
    res.status(401).json({ error: "Invalid authentication token." });
    return;
  }

  next();
};
