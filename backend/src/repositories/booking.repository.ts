import type { Prisma } from "../generated/prisma/client.js";

export function createBookingRecord(
  transaction: Prisma.TransactionClient,
  data: Pick<Prisma.BookingUncheckedCreateInput, "eventId" | "userId" | "ticketQuantity" | "totalPrice">,
) {
  return transaction.booking.create({
    data,
    select: {
      id: true, userId: true, eventId: true, ticketQuantity: true,
      totalPrice: true, status: true, bookedAt: true,
    },
  });
}

export async function hasBookingHistory(transaction: Prisma.TransactionClient, eventId: string) {
  return Boolean(await transaction.booking.findFirst({ where: { eventId }, select: { id: true } }));
}
