import type { RequestHandler, Response } from "express";
import type { Role } from "../generated/prisma/enums.js";
import { verifyAccessToken } from "../utils/jwt.js";

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; role: Role };
    }
  }
}

export function rejectAuthentication(res: Response, message = "Authentication required.") {
  res.set("WWW-Authenticate", "Bearer").status(401).json({ error: message });
}

export const authenticate: RequestHandler = (req, res, next) => {
  const [authorization, ...additionalFields] = req.headersDistinct.authorization ?? [];
  if (authorization === undefined) {
    rejectAuthentication(res);
    return;
  }

  const token = /^Bearer +(\S+)$/i.exec(authorization)?.[1];
  if (additionalFields.length > 0 || !token) {
    rejectAuthentication(res, "Invalid authorization header.");
    return;
  }

  try {
    const { sub, role } = verifyAccessToken(token);
    req.auth = { userId: sub, role };
  } catch {
    rejectAuthentication(res, "Invalid authentication token.");
    return;
  }

  next();
};
