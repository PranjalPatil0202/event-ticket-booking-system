export class StaleEventVersionError extends Error {
  constructor() {
    super("This event changed since you opened it.");
    this.name = "StaleEventVersionError";
  }
}
