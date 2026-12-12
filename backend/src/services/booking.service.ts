import { EventConflictError } from "../exceptions/event-conflict.error.js";
import { EventNotFoundError } from "../exceptions/event-not-found.error.js";
import { Prisma } from "../generated/prisma/client.js";
import { createBookingRecord, findBookingsByUserId } from "../repositories/booking.repository.js";
import { deductEventSeats, withLockedEvent } from "../repositories/event.repository.js";

const BookingDecimal = Prisma.Decimal.clone({ precision: 22 });

export function bookEvent(eventId: string, userId: string, tickets: number) {
  return withLockedEvent(eventId, async (transaction, event) => {
    if (!event) throw new EventNotFoundError();
    assertBookable(event, tickets);

    const total = new BookingDecimal(event.price.toString()).times(tickets);
    await deductEventSeats(transaction, eventId, tickets);
    return createBookingRecord(transaction, { eventId, userId, ticketQuantity: tickets, totalPrice: total.toFixed(2) });
  });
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
