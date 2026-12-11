import jwt from "jsonwebtoken";
import type { Role } from "../generated/prisma/enums.js";

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret.trim(), "utf8") < 32) {
    throw new Error("JWT_SECRET must contain at least 32 bytes.");
  }
  if (process.env.JWT_EXPIRES_IN !== "1h") {
    throw new Error("JWT_EXPIRES_IN must be set to 1h.");
  }
  return secret;
}

export function verifyAccessToken(token: string) {
  return jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
}

export function signAccessToken({ id, role }: { id: string; role: Role }) {
  return jwt.sign({ role }, getJwtSecret(), {
    algorithm: "HS256",
    subject: id,
    expiresIn: 3600,
  });
}
