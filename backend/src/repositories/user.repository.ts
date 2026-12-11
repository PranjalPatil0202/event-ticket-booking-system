import { prisma } from "../config/prisma.js";
import { Prisma } from "../generated/prisma/client.js";

const publicUserSelect = { id: true, name: true, email: true, role: true } as const;

export async function createUser(data: { name: string; email: string; passwordHash: string }) {
  try {
    return await prisma.user.create({
      data,
      select: publicUserSelect,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return null;
    }
    throw error;
  }
}

export function findUserForAuthentication(email: string) {
  return prisma.user.findUnique({
    where: { email },
    select: { ...publicUserSelect, passwordHash: true },
  });
}
