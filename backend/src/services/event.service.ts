import { createEventRecord } from "../repositories/event.repository.js";
import type { EventCreationInput } from "../validators/event.validator.js";

export function createEvent(details: EventCreationInput) {
  return createEventRecord(details);
}
