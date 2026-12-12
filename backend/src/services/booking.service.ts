import { EventConflictError } from "../exceptions/event-conflict.error.js";
import { EventNotFoundError } from "../exceptions/event-not-found.error.js";
import { findEventRecord } from "../repositories/event.repository.js";

export async function validateBookableEvent(eventId: string, tickets: number) {
  const event = await findEventRecord(eventId);
  if (!event) throw new EventNotFoundError();

  assertBookable(event, tickets);
}

function assertBookable(event: { dateTime: Date; availableSeats: number }, tickets: number) {
  if (event.dateTime.getTime() <= Date.now()) {
    throw new EventConflictError("Event has already started.");
  }
  if (tickets > event.availableSeats) {
    throw new EventConflictError("Not enough seats available.");
  }
}
