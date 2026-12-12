import { DuplicateEventCodeError } from "../exceptions/duplicate-event-code.error.js";
import { EventNotFoundError } from "../exceptions/event-not-found.error.js";
import { InvalidEventDateError } from "../exceptions/invalid-event-date.error.js";
import { createEventRecord, deleteEventRecord, findUpcomingEvents, updateEventRecord } from "../repositories/event.repository.js";
import type { EventCreationInput, EventSearchInput } from "../validators/event.validator.js";

export async function createEvent(details: EventCreationInput) {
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

export async function updateEvent(id: string, details: EventCreationInput) {
  requireFutureStart(details.dateTime);
  const result = await updateEventRecord(id, details);
  if (result.kind === "missing") throw new EventNotFoundError();
  if (result.kind === "conflict") throw new DuplicateEventCodeError();

  return result.event;
}

export async function deleteEvent(id: string) {
  if (!(await deleteEventRecord(id))) throw new EventNotFoundError();
}
