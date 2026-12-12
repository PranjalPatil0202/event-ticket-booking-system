export function serializeEvent<T extends { price: { toFixed(places: number): string } }>(event: T) {
  return { ...event, price: event.price.toFixed(2) };
}
