import type { Event, EventInput } from "../api/contracts";
import { Input } from "../components/ui";

const maxSeats = 2_147_483_647;
const pricePattern = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/;
const textFields = [
  ["eventCode", "Event code"],
  ["name", "Event name"],
  ["venue", "Venue"],
  ["category", "Category"],
] as const;

export type EventFieldErrors = Partial<Record<keyof EventInput | "seats", string>>;

export function parseSeats(value: string, minimum: 0 | 1) {
  const count = Number(value);
  return /^\d+$/.test(value) && count >= minimum && count <= maxSeats ? count : null;
}

export function parseEventForm(form: FormData) {
  const read = (name: string) => String(form.get(name) ?? "").trim();
  const errors: EventFieldErrors = {};
  const code = read("eventCode");
  const name = read("name");
  const venue = read("venue");
  const category = read("category");
  const start = read("dateTime");
  const price = read("price");
  const availableSeats = parseSeats(read("availableSeats"), 0);
  const date = new Date(start + "Z");

  for (const [field, label] of textFields) {
    if (!read(field)) errors[field] = `${label} is required.`;
  }
  if (!datePattern.test(start) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 16) !== start.slice(0, 16)) {
    errors.dateTime = "Enter a valid event start time in UTC.";
  } else if (date.getTime() <= Date.now()) {
    errors.dateTime = "Choose a future start time.";
  }
  if (!pricePattern.test(price)) {
    errors.price = "Enter a nonnegative price with up to 10 whole digits and 2 decimal places.";
  }
  if (availableSeats === null) {
    errors.availableSeats = "Enter a whole number of seats from 0 to 2,147,483,647.";
  }

  const data: EventInput | undefined = Object.keys(errors).length || availableSeats === null ? undefined : {
    eventCode: code.toUpperCase(), name, venue, category, dateTime: date.toISOString(), price, availableSeats,
  };
  return { data, errors };
}

export function EventFields({ event, errors }: { event?: Event; errors: EventFieldErrors }) {
  return (
    <>
      <div className="admin-field-grid">
        {textFields.map(([key, label]) => (
          <Input key={key} name={key} label={label} defaultValue={event?.[key]} error={errors[key]} required />
        ))}
        <Input name="dateTime" label="Event start (UTC)" type="datetime-local" step="0.001"
          defaultValue={event ? new Date(event.dateTime).toISOString().slice(0, -1) : undefined}
          error={errors.dateTime} required />
        <Input name="price" label="Ticket price" inputMode="decimal" placeholder="0.00"
          defaultValue={event?.price} error={errors.price} required />
        <Input name="availableSeats" label="Available seats" inputMode="numeric" placeholder="0"
          defaultValue={event?.availableSeats} error={errors.availableSeats} required />
      </div>
      <p className="field-hint">The start time uses UTC. Enter the ticket price as a decimal amount.</p>
    </>
  );
}
