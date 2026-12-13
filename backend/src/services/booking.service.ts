import { withMutationReceipt } from "../repositories/mutation-receipt.repository.js";
import { BookingNotFoundError } from "../exceptions/booking-not-found.error.js";
import type { BookingStatus } from "../generated/prisma/enums.js";
import { EventConflictError } from "../exceptions/event-conflict.error.js";
import { EventNotFoundError } from "../exceptions/event-not-found.error.js";
import { Prisma } from "../generated/prisma/client.js";
import { createBookingRecord, findBookingsByUserId, findCancellationTarget, findOwnedBooking, markBookingCancelled } from "../repositories/booking.repository.js";
import { deductEventSeats, incrementEventSeats, withLockedEvent } from "../repositories/event.repository.js";

const BookingDecimal = Prisma.Decimal.clone({ precision: 22 });

export function bookEvent(eventId: string, userId: string, tickets: number, key?: string) {
  const receipt = key ? { userId, key, operation: "book" as const, fingerprint: eventId.toLowerCase() + ":" + tickets } : undefined;
  return withMutationReceipt(receipt, (existingTransaction) => withLockedEvent(eventId, async (transaction, event) => {
    if (!event) throw new EventNotFoundError();
    assertBookable(event, tickets);

    const total = new BookingDecimal(event.price.toString()).times(tickets);
    await deductEventSeats(transaction, eventId, tickets);
    const booking = await createBookingRecord(transaction, { eventId, userId, ticketQuantity: tickets, totalPrice: total.toFixed(2) });
    return { ...booking, totalPrice: booking.totalPrice.toFixed(2), bookedAt: booking.bookedAt.toISOString() };
  }, existingTransaction));
}

function assertBookable(event: { dateTime: Date; availableSeats: number }, tickets: number) {
  if (event.dateTime.getTime() <= Date.now()) {
    throw new EventConflictError("Event has already started.");
  }
  if (tickets > event.availableSeats) {
    throw new EventConflictError("Not enough seats available.");
  }
}

export function listUserBookings(userId: string) {
  return findBookingsByUserId(userId);
}

export async function cancelBooking(id: string, userId: string) {
  // Resolve the event ID without locking the booking. All mutations lock the event first.
  const target = await findCancellationTarget(id, userId);
  if (!target) throw new BookingNotFoundError();

  return withLockedEvent(target.eventId, async (transaction, event) => {
    if (!event) throw new BookingNotFoundError();
    const booking = await findOwnedBooking(transaction, id, userId, event.id);
    if (!booking) throw new BookingNotFoundError();
    assertCancellationEligible(booking, event.dateTime);

    const cancelled = await markBookingCancelled(transaction, booking.id);
    if (!(await incrementEventSeats(transaction, event.id, booking.ticketQuantity))) {
      throw new EventConflictError("Restoring seats would exceed the inventory limit.");
    }

    return cancelled;
  });
}

function assertCancellationEligible(booking: { status: BookingStatus }, dateTime: Date) {
  if (booking.status !== "CONFIRMED") throw new EventConflictError("Booking is already cancelled.");
  if (dateTime.getTime() <= Date.now()) throw new EventConflictError("Event has already started.");
}
