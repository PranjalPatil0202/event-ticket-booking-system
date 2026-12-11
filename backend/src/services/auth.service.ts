import { hash } from "bcryptjs";
import { prisma } from "../config/prisma.js";
import { Prisma } from "../generated/prisma/client.js";
import type { RegistrationInput } from "../validators/auth.validator.js";

const passwordWorkFactor = 12;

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
