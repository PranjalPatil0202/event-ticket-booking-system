import jwt from "jsonwebtoken";
import { z } from "zod";
import { requireJwtSecret } from "../config/environment.js";
import { Role } from "../generated/prisma/enums.js";

const accessTokenClaims = z.object({
  sub: z.uuid(),
  role: z.enum(Role),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().nonnegative(),
}).refine(({ iat, exp }) => iat <= Math.floor(Date.now() / 1000) && exp > iat);

export function verifyAccessToken(token: string) {
  const claims = jwt.verify(token, requireJwtSecret(), { algorithms: ["HS256"] });
  return accessTokenClaims.parse(claims);
}

export function signAccessToken({ id, role }: { id: string; role: Role }) {
  return jwt.sign({ role }, requireJwtSecret(), {
    algorithm: "HS256",
    subject: id,
    expiresIn: 3600,
  });
}
