import type { PersonalBooking } from "../api/contracts";

export function cancellationBlock(booking: PersonalBooking, now: number) {
  if (booking.status === "CANCELLED") return "Booking is already cancelled.";
  if (Date.parse(booking.event.dateTime) <= now) return "Event has already started.";
}

export function ticketLabel(quantity: number) {
  return `${quantity} ${quantity === 1 ? "ticket" : "tickets"}`;
}
