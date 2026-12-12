import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import type { Booking, Event } from "../api/contracts";
import { useSession } from "../auth/session";
import { Button, Dialog, ErrorMessage, Input, Loading } from "../components/ui";
import { formatDateTime, formatPrice, seatLabel } from "./event-format";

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
  const { authenticatedRequest } = useSession();
  const [value, setValue] = useState("1");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const attempt = useRef<AbortController | null>(null);
  const quantity = ticketCount(value);
  const disabled = started || refreshing || availabilityUnknown || event.availableSeats <= 0;

  useEffect(() => () => attempt.current?.abort(), []);

  async function submit(eventSubmit: FormEvent<HTMLFormElement>) {
    eventSubmit.preventDefault();
    if (attempt.current || disabled) return;
    if (Date.parse(event.dateTime) <= Date.now()) {
      setError("Event has already started.");
      onConflict();
      return;
    }
    if (quantity === null) {
      setError("Enter a positive whole number of tickets.");
      return;
    }
    if (quantity > event.availableSeats) {
      setError(event.availableSeats === 1 ? "Only 1 seat is available." : `Only ${event.availableSeats} seats are available.`);
      return;
    }

    setError("");
    setPending(true);
    const controller = new AbortController();
    attempt.current = controller;
    try {
      const booking = await authenticatedRequest<Booking>(`/events/${encodeURIComponent(event.id)}/book`, {
        method: "POST", json: { tickets: quantity }, signal: controller.signal,
      });
      if (!controller.signal.aborted) onBooked(booking);
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof ApiError ? error.message : "Booking could not be completed. Try again.");
        if (error instanceof ApiError && (error.status === 409 || error.status === 404)) onConflict();
      }
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <Dialog title={`Book ${event.name}`} onClose={onClose} canClose={!pending}>
      <p className="booking-meta">{event.venue} · {formatDateTime(event.dateTime)}</p>
      <dl className="booking-summary">
        <div><dt>Price per ticket</dt><dd>{formatPrice(event.price)}</dd></div>
        <div><dt>Availability</dt><dd>{refreshing ? "Checking seats…" : started ? "Event started" : availabilityUnknown ? "Unavailable" : seatLabel(event.availableSeats)}</dd></div>
      </dl>
      <form onSubmit={submit} className="booking-form" noValidate aria-busy={pending}>
        <Input label="Ticket quantity" name="tickets" inputMode="numeric" value={value}
          disabled={pending || disabled} onChange={(change) => { setValue(change.target.value); setError(""); }} />
        <div className="booking-total">
          <span>Estimated total</span>
          <output aria-label="Estimated total">{quantity === null ? "—" : formatPrice(event.price, quantity)}</output>
        </div>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {refreshing && <Loading label="Refreshing availability…" />}
        <Button type="submit" disabled={pending || disabled}>{pending ? "Booking…" : "Confirm booking"}</Button>
      </form>
    </Dialog>
  );
}
