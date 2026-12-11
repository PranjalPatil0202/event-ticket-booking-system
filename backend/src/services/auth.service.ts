import bcrypt, { hash } from "bcryptjs";
import { prisma } from "../config/prisma.js";
import { Prisma } from "../generated/prisma/client.js";
import type { LoginInput, RegistrationInput } from "../validators/auth.validator.js";

const passwordWorkFactor = 12;
// Compare against a dummy hash at the registration work factor for unknown emails.
const dummyPasswordHash = "$2b$12$gKJPeQhmQGBkREkto0bJ3O8jXTIXOp8xH74YQGwCVGYaTg2XjR7m6";

export async function registerUser({ name, email, password }: RegistrationInput) {
  const passwordHash = await hash(password, passwordWorkFactor);

  try {
    return await prisma.user.create({
      data: { name, email, passwordHash },
      select: { id: true, name: true, email: true, role: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return null;
    }
    throw error;
  }
}

export async function verifyCredentials({ email, password }: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, role: true, passwordHash: true },
  });
  const matches = await bcrypt.compare(password, user?.passwordHash ?? dummyPasswordHash);

  if (!user || !matches) return null;

  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
