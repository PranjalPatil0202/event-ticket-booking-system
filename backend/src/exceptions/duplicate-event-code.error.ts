export class DuplicateEventCodeError extends Error {
  constructor() {
    super("Event code is already registered.");
    this.name = "DuplicateEventCodeError";
  }
}
