export class InvalidEventDateError extends Error {
  constructor() {
    super("Event start time must be in the future.");
    this.name = "InvalidEventDateError";
  }
}
