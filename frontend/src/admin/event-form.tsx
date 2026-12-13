import { CalendarDays, Tag, Ticket } from "lucide-react";
import { useId, useState } from "react";
import type { Event, EventInput } from "../api/contracts";
import { Input } from "../components/ui";
import { browserTimezone } from "../events/event-format";
import { CategoryField } from "./category-field";
import type { EventDraft } from "./event-drafts";

const maxSeats = 2_147_483_647;
const pricePattern = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;
const datePattern = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2}(?:\.\d{1,3})?)?$/;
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

function localMinute(date: Date) {
  const wallTime = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return wallTime.toISOString().slice(0, 16);
}

export function parseLocalStart(value: string, originalStart?: string) {
  const minute = datePattern.exec(value)?.[1];
  if (!minute) return;

  // Preserve the stored seconds and milliseconds, including during a repeated local hour.
  if (originalStart) {
    const original = new Date(originalStart);
    if (localMinute(original) === minute) return original;
  }

  const date = new Date(`${minute}:00.000`);
  if (Number.isFinite(date.getTime()) && localMinute(date) === minute) return date;
}

export function parseEventForm(form: FormData, originalStart?: string) {
  const read = (name: string) => String(form.get(name) ?? "").trim();
  const errors: EventFieldErrors = {};
  const code = read("eventCode");
  const name = read("name");
  const venue = read("venue");
  const category = read("category");
  const start = read("dateTime");
  const price = read("price");
  const availableSeats = parseSeats(read("availableSeats"), 0);
  const date = parseLocalStart(start, originalStart);

  for (const [field, label] of textFields) {
    if (!read(field)) errors[field] = `${label} is required.`;
  }
  if (!start) {
    errors.dateTime = "Choose a local start date and time.";
  } else if (!date) {
    errors.dateTime = "Choose a valid local start time. Daylight saving changes may skip some times.";
  } else if (date.getTime() <= Date.now()) {
    errors.dateTime = "Choose a future start time.";
  }
  if (!pricePattern.test(price)) {
    errors.price = "Enter a nonnegative price with up to 10 whole digits and 2 decimal places.";
  }
  if (availableSeats === null) {
    errors.availableSeats = "Enter a whole number of seats from 0 to 2,147,483,647.";
  }

  const data: EventInput | undefined = Object.keys(errors).length || !date || availableSeats === null ? undefined : {
    eventCode: code.toUpperCase(), name, venue, category, dateTime: date.toISOString(), price, availableSeats,
  };
  return { data, errors };
}

export function EventFields({ event, errors, draft, onCategorySelect }: {
  event?: Event;
  errors: EventFieldErrors;
  draft?: EventDraft;
  onCategorySelect?: (value: string) => void;
}) {
  const id = useId();
  const values = draft?.values;
  const zone = browserTimezone();
  const [localDraft, setLocalDraft] = useState(() =>
    draft?.startInstant && draft.timeZone !== zone ? localMinute(new Date(draft.startInstant)) : values?.dateTime.slice(0, 16));
  const initialStart = event ? localMinute(new Date(event.dateTime)) : "";

  return (
    <>
      <p className="event-field-hint">Fields marked with an asterisk are required.</p>
      <fieldset className="event-form-section">
        <legend><span className="event-form-legend"><Tag size={17} aria-hidden="true" />Event details</span></legend>
        <div className="admin-field-grid">
          <div>
            <Input name="eventCode" label="Event code" placeholder="e.g. ACOUSTIC-01"
              defaultValue={values?.eventCode ?? event?.eventCode} error={errors.eventCode} required showRequired aria-describedby={`${id}-code`} />
            <p id={`${id}-code`} className="event-field-hint">Use a unique code for this event.</p>
          </div>
          <Input name="name" label="Event name" placeholder="e.g. Acoustic Night"
            defaultValue={values?.name ?? event?.name} error={errors.name} required showRequired />
          <CategoryField initialValue={values?.category ?? event?.category} error={errors.category} onSelect={onCategorySelect} />
        </div>
      </fieldset>
      <fieldset className="event-form-section">
        <legend><span className="event-form-legend"><CalendarDays size={17} aria-hidden="true" />Date and venue</span></legend>
        <div className="admin-field-grid">
          <Input name="venue" label="Venue" placeholder="e.g. Main Auditorium"
            defaultValue={values?.venue ?? event?.venue} error={errors.venue} required showRequired />
          <Input name="dateTime" label="Event start (local time)" type="datetime-local" step="60"
            value={localDraft ?? initialStart} onChange={(event) => setLocalDraft(event.target.value.slice(0, 16))}
            error={errors.dateTime} required showRequired aria-describedby={`${id}-time`} />
        </div>
        <p id={`${id}-time`} className="event-field-hint">Times use your local timezone ({zone}) and are saved in UTC.</p>
      </fieldset>
      <fieldset className="event-form-section">
        <legend><span className="event-form-legend"><Ticket size={17} aria-hidden="true" />Tickets</span></legend>
        <div className="admin-field-grid">
          <Input name="price" label="Ticket price" inputMode="decimal" placeholder="e.g. 499.00" visualPrefix="₹"
            defaultValue={values?.price ?? event?.price} error={errors.price} required showRequired aria-describedby={`${id}-price`} />
          <Input name="availableSeats" label="Available seats" inputMode="numeric" placeholder="e.g. 120"
            defaultValue={values?.availableSeats ?? event?.availableSeats} error={errors.availableSeats} required showRequired />
        </div>
        <p id={`${id}-price`} className="event-field-hint">Enter the price in rupees with up to two decimal places. Use 0 for a free event.</p>
      </fieldset>
    </>
  );
}
