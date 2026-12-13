import { StaleEventVersionError } from "../exceptions/stale-event-version.error.js";
import { withMutationReceipt } from "../repositories/mutation-receipt.repository.js";
import { serializeEvent } from "../serializers/event.serializer.js";
import { DuplicateEventCodeError } from "../exceptions/duplicate-event-code.error.js";
import { EventConflictError } from "../exceptions/event-conflict.error.js";
import { confirmedQuantityFits, hasBookingHistory } from "../repositories/booking.repository.js";
import { EventNotFoundError } from "../exceptions/event-not-found.error.js";
import { InvalidEventDateError } from "../exceptions/invalid-event-date.error.js";
import { createEventRecord, deleteEventRecord, findUpcomingEvents, incrementEventSeats, updateEventRecord, withLockedEvent } from "../repositories/event.repository.js";
import type { EventWriteInput, EventSearchInput } from "../validators/event.validator.js";

export async function createEvent(details: EventWriteInput) {
  requireFutureStart(details.dateTime);

  const event = await createEventRecord(details);
  if (!event) throw new DuplicateEventCodeError();

  return event;
}

export function listUpcomingEvents(filters: EventSearchInput = {}) {
  return findUpcomingEvents(new Date(), filters);
}

function requireFutureStart(dateTime: Date) {
  if (dateTime.getTime() <= Date.now()) throw new InvalidEventDateError();
}

export function updateEvent(id: string, details: EventWriteInput, expectedVersion?: string) {
  return withLockedEvent(id, async (transaction, event) => {
    if (!event) throw new EventNotFoundError();

    if (expectedVersion !== undefined && event.updatedAt.toISOString() !== expectedVersion) throw new StaleEventVersionError();

    const { name, venue, category, eventCode, price, availableSeats, dateTime } = details;
    let changes: Partial<EventWriteInput> = details;
    if (await hasBookingHistory(transaction, id)) {
      if (event.eventCode !== eventCode || !event.price.equals(price) ||
          event.availableSeats !== availableSeats || event.dateTime.getTime() !== dateTime.getTime()) {
        throw new EventConflictError("Only descriptive fields can change after bookings exist.");
      }
      changes = { name, venue, category };
    } else {
      requireFutureStart(dateTime);
    }

    const result = await updateEventRecord(transaction, id, changes);
    if (result.kind === "missing") throw new EventNotFoundError();
    if (result.kind === "conflict") throw new DuplicateEventCodeError();
    return result.event;
  });
}

export function deleteEvent(id: string) {
  return withLockedEvent(id, async (transaction, event) => {
    if (!event) throw new EventNotFoundError();
    if (await hasBookingHistory(transaction, id)) {
      throw new EventConflictError("Events with booking history cannot be deleted.");
    }
    if (!(await deleteEventRecord(transaction, id))) throw new EventNotFoundError();
  });
}

export function addEventSeats(id: string, seats: number, userId: string, key?: string) {
  const receipt = key ? { userId, key, operation: "add-seats" as const, fingerprint: id.toLowerCase() + ":" + seats } : undefined;
  return withMutationReceipt(receipt, (existingTransaction) => withLockedEvent(id, async (transaction, event) => {
    if (!event) throw new EventNotFoundError();
    if (event.dateTime.getTime() <= Date.now()) throw new EventConflictError("Event has already started.");

    // Reserve space for all outstanding tickets while holding the event lock.
    const remainingCapacity = 2_147_483_647n - BigInt(event.availableSeats) - BigInt(seats);
    if (remainingCapacity < 0n || !(await confirmedQuantityFits(transaction, id, remainingCapacity))) {
      throw new EventConflictError("Adding seats would exceed the inventory limit.");
    }

    const updated = await incrementEventSeats(transaction, id, seats);
    if (!updated) throw new EventConflictError("Adding seats would exceed the inventory limit.");

    return {
      ...serializeEvent(updated),
      dateTime: updated.dateTime.toISOString(),
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }, existingTransaction));
}
