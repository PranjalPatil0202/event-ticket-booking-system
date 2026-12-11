import { prisma } from "../config/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";

type NewEventRecord = Pick<
  Prisma.EventCreateInput,
  "eventCode" | "name" | "venue" | "category" | "dateTime" | "price" | "availableSeats"
>;

export function createEventRecord(data: NewEventRecord) {
  return prisma.event.create({
    data,
    select: {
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
    },
  });
}
