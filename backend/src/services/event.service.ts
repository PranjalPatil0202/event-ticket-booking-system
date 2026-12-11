import { InvalidEventDateError } from "../exceptions/invalid-event-date.error.js";
import { createEventRecord } from "../repositories/event.repository.js";
import type { EventCreationInput } from "../validators/event.validator.js";

export function createEvent(details: EventCreationInput) {
  if (details.dateTime.getTime() <= Date.now()) throw new InvalidEventDateError();

  return createEventRecord(details);
}
