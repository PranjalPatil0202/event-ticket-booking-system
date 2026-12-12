import { prisma } from "../config/prisma.js";
import { Prisma } from "../generated/prisma/client.js";
import type { EventSearchInput } from "../validators/event.validator.js";

const publicEventSelect = {
  id: true,
  eventCode: true,
  name: true,
  venue: true,
  category: true,
  dateTime: true,
  price: true,
  availableSeats: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.EventSelect;

type EventWriteData = Pick<
  Prisma.EventCreateInput,
  "eventCode" | "name" | "venue" | "category" | "dateTime" | "price" | "availableSeats"
>;

function isEventCodeConflict(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return false;

  const target = error.meta?.target;
  return Array.isArray(target) && target.includes("eventCode");
}

export async function createEventRecord(data: EventWriteData) {
  try {
    return await prisma.event.create({
      data,
      select: publicEventSelect,
    });
  } catch (error) {
    if (isEventCodeConflict(error)) return null;
    throw error;
  }
}

function containsIgnoringCase(value: string | undefined): Prisma.StringFilter | undefined {
  if (value === undefined) return undefined;
  return { contains: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" };
}

export function findUpcomingEvents(now: Date, filters: EventSearchInput) {
  return prisma.event.findMany({
    where: {
      dateTime: { gt: now, gte: filters.dateFrom, lte: filters.dateTo },
      name: containsIgnoringCase(filters.name),
      venue: containsIgnoringCase(filters.venue),
      category: containsIgnoringCase(filters.category),
      price: { gte: filters.minPrice, lte: filters.maxPrice },
    },
    orderBy: [{ dateTime: "asc" }, { id: "asc" }],
    select: publicEventSelect,
  });
}

export async function updateEventRecord(id: string, data: EventWriteData) {
  try {
    const event = await prisma.event.update({ where: { id }, data, select: publicEventSelect });
    return { kind: "updated", event } as const;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return { kind: "missing" } as const;
    if (isEventCodeConflict(error)) return { kind: "conflict" } as const;
    throw error;
  }
}

export async function deleteEventRecord(id: string) {
  const { count } = await prisma.event.deleteMany({ where: { id } });
  return count === 1;
}

export function findEventRecord(id: string) {
  return prisma.event.findUnique({ where: { id }, select: publicEventSelect });
}
