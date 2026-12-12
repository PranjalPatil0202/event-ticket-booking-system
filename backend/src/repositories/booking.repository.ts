import { prisma } from "../config/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";

const bookingFields = {
  id: true, ticketQuantity: true, totalPrice: true, status: true, bookedAt: true,
} satisfies Prisma.BookingSelect;

export function createBookingRecord(
  transaction: Prisma.TransactionClient,
  data: Pick<Prisma.BookingUncheckedCreateInput, "eventId" | "userId" | "ticketQuantity" | "totalPrice">,
) {
  return transaction.booking.create({
    data,
    select: {
      ...bookingFields, userId: true, eventId: true,
    },
  });
}

export async function hasBookingHistory(transaction: Prisma.TransactionClient, eventId: string) {
  return Boolean(await transaction.booking.findFirst({ where: { eventId }, select: { id: true } }));
}

export function findBookingsByUserId(userId: string) {
  return prisma.booking.findMany({
    where: { userId },
    orderBy: [{ bookedAt: "desc" }, { id: "asc" }],
    select: {
      ...bookingFields,
      event: {
        select: { id: true, eventCode: true, name: true, venue: true, category: true, dateTime: true, price: true },
      },
    },
  });
}

export function findCancellationTarget(id: string, userId: string) {
  return prisma.booking.findFirst({ where: { id, userId }, select: { eventId: true } });
}

export function findOwnedBooking(
  transaction: Prisma.TransactionClient, id: string, userId: string, eventId: string,
) {
  return transaction.booking.findFirst({
    where: { id, userId, eventId },
    select: { id: true, status: true, ticketQuantity: true },
  });
}

export function markBookingCancelled(transaction: Prisma.TransactionClient, id: string) {
  return transaction.booking.update({
    where: { id },
    data: { status: "CANCELLED" },
    select: { ...bookingFields, userId: true, eventId: true },
  });
}

export async function confirmedQuantityFits(transaction: Prisma.TransactionClient, eventId: string, capacity: bigint) {
  const [result] = await transaction.$queryRaw<{ fits: boolean }[]>`
    SELECT COALESCE(SUM("ticketQuantity"::bigint), 0) <= ${capacity}::bigint AS fits
    FROM "Booking"
    WHERE "eventId" = ${eventId}::uuid AND "status" = 'CONFIRMED'
  `;
  return result.fits;
}
