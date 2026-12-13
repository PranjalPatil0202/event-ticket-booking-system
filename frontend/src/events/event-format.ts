export function browserTimezone() {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function minorUnits(decimal: string) {
  const [whole, fraction = ""] = decimal.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function formatPrice(decimal: string, quantity = 1) {
  const total = minorUnits(decimal) * BigInt(quantity);
  const whole = (total / 100n).toLocaleString("en-US");
  return whole + "." + (total % 100n).toString().padStart(2, "0");
}

export function seatLabel(seats: number) {
  if (seats <= 0) return "Sold out";
  return seats === 1 ? "1 seat available" : `${seats} seats available`;
}
