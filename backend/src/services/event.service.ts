import { DuplicateEventCodeError } from "../exceptions/duplicate-event-code.error.js";
import { InvalidEventDateError } from "../exceptions/invalid-event-date.error.js";
import { createEventRecord, findUpcomingEvents } from "../repositories/event.repository.js";
import type { EventCreationInput, EventSearchInput } from "../validators/event.validator.js";

export async function createEvent(details: EventCreationInput) {
  if (details.dateTime.getTime() <= Date.now()) throw new InvalidEventDateError();

  const event = await createEventRecord(details);
  if (!event) throw new DuplicateEventCodeError();

  return event;
}

export function listUpcomingEvents(filters: EventSearchInput = {}) {
  return findUpcomingEvents(new Date(), filters);
}
