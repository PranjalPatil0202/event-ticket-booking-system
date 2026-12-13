import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import { beginIntent, finishIntent, pendingIntent } from "../api/mutation-intent";
import type { Booking, Event } from "../api/contracts";
import { useSession } from "../auth/session";
import { Button, Dialog, ErrorMessage, Input, Loading } from "../components/ui";
import { formatDateTime, formatPrice, seatLabel } from "./event-format";
import { EventCover } from "./event-cover";

function ticketCount(value: string) {
  const quantity = Number(value);
  return /^\d+$/.test(value) && quantity >= 1 && quantity <= 2_147_483_647 ? quantity : null;
}

interface BookingDialogProps {
  event: Event;
  started: boolean;
  refreshing: boolean;
  availabilityUnknown: boolean;
  onClose: () => void;
  onBooked: (booking: Booking) => void;
  onConflict: () => void;
}

export function BookingDialog({
  event, started, refreshing, availabilityUnknown, onClose, onBooked, onConflict,
}: BookingDialogProps) {
  const { authenticatedRequest, session } = useSession();
  const scope = session?.user.id + ":book:" + event.id;
  const [value, setValue] = useState(() => String(pendingIntent(scope)?.quantity ?? 1));
  const [unknown, setUnknown] = useState(() => Boolean(pendingIntent(scope)));
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const attempt = useRef<AbortController | null>(null);
  const quantity = ticketCount(value);
  const disabled = !unknown && (started || refreshing || availabilityUnknown || event.availableSeats <= 0);

  useEffect(() => () => attempt.current?.abort(), []);

  async function submit(eventSubmit: FormEvent<HTMLFormElement>) {
    eventSubmit.preventDefault();
    if (attempt.current || disabled) return;
    if (!unknown && Date.parse(event.dateTime) <= Date.now()) {
      setError("Event has already started.");
      onConflict();
      return;
    }
    if (quantity === null) {
      setError("Enter a positive whole number of tickets.");
      return;
    }
    if (!unknown && quantity > event.availableSeats) {
      setError(event.availableSeats === 1 ? "Only 1 seat is available." : `Only ${event.availableSeats} seats are available.`);
      return;
    }

    setError("");
    setPending(true);
    const controller = new AbortController();
    attempt.current = controller;
    const key = beginIntent(scope, quantity);
    try {
      const booking = await authenticatedRequest<Booking>(`/events/${encodeURIComponent(event.id)}/book`, {
        method: "POST", json: { tickets: quantity }, signal: controller.signal, headers: { "Idempotency-Key": key },
      });
      finishIntent(scope, key);
      if (!controller.signal.aborted) onBooked(booking);
    } catch (error) {
      if (!controller.signal.aborted) {
        const uncertain = error instanceof ApiError && error.outcomeUnknown;
        setUnknown(uncertain);
        if (!uncertain) finishIntent(scope, key);
        setError(uncertain ? "The booking outcome is unknown. Retry this booking safely or check My bookings."
          : error instanceof ApiError ? error.message : "Booking could not be completed. Try again.");
        if (error instanceof ApiError && (uncertain || error.status === 409 || error.status === 404)) onConflict();
      }
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <Dialog title={`Book ${event.name}`} onClose={onClose} canClose={!pending}>
      <div className="dialog-event-summary">
        <EventCover category={event.category} />
        <div><strong>{event.name}</strong><p className="booking-meta">{event.venue} · {formatDateTime(event.dateTime)}</p></div>
      </div>
      <dl className="booking-summary">
        <div><dt>Price per ticket</dt><dd className="event-price">{formatPrice(event.price)}</dd></div>
        <div><dt>Availability</dt><dd>{refreshing ? "Checking seats…" : started ? "Event started" : availabilityUnknown ? "Unavailable" : seatLabel(event.availableSeats)}</dd></div>
      </dl>
      <form onSubmit={submit} className="booking-form" noValidate aria-busy={pending}>
        <div className="quantity-stepper">
          <Button variant="secondary" aria-label="Remove a ticket" disabled={pending || disabled || unknown || quantity === null || quantity <= 1}
            onClick={() => { if (quantity !== null) setValue(String(quantity - 1)); setError(""); }}><Minus size={18} aria-hidden="true" /></Button>
          <Input label="Ticket quantity" name="tickets" inputMode="numeric" value={value}
            disabled={pending || disabled || unknown} onChange={(change) => { setValue(change.target.value); setError(""); }} />
          <Button variant="secondary" aria-label="Add a ticket" disabled={pending || disabled || unknown || quantity === null || quantity >= event.availableSeats}
            onClick={() => { if (quantity !== null) setValue(String(quantity + 1)); setError(""); }}><Plus size={18} aria-hidden="true" /></Button>
        </div>
        <div className="booking-total">
          <span>Estimated total</span>
          <output className={quantity === null ? undefined : "event-price"} aria-label="Estimated total">{quantity === null ? "—" : formatPrice(event.price, quantity)}</output>
        </div>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {refreshing && <Loading label="Refreshing availability…" />}
        <div className="dialog-actions">
          <Button variant="secondary" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={pending || disabled}>{pending ? "Booking…" : "Confirm booking"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
