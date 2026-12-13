import { TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import type { Booking, PersonalBooking } from "../api/contracts";
import { useSession } from "../auth/session";
import { Button, Dialog, ErrorMessage, Loading } from "../components/ui";
import { cancellationBlock, ticketLabel } from "./cancellation";
import { EventCover } from "../events/event-cover";
import { formatDateTime, formatPrice } from "../events/event-format";

export function CancellationDialog({ booking, blocked, refreshing, onClose, onCancelled, onConflict }: {
  booking: PersonalBooking;
  blocked?: string;
  refreshing: boolean;
  onClose: () => void;
  onCancelled: (booking: Booking) => void;
  onConflict: () => void;
}) {
  const { authenticatedRequest } = useSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [unknown, setUnknown] = useState(false);
  const attempt = useRef<AbortController | null>(null);

  useEffect(() => () => attempt.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (attempt.current || blocked || refreshing) return;

    const reason = cancellationBlock(booking, Date.now());
    if (reason) {
      setError(reason);
      return;
    }

    const controller = new AbortController();
    attempt.current = controller;
    setPending(true);
    setError("");
    try {
      const cancelled = await authenticatedRequest<Booking>(`/bookings/${encodeURIComponent(booking.id)}/cancel`, {
        method: "POST", signal: controller.signal,
      });
      if (!controller.signal.aborted) onCancelled(cancelled);
    } catch (error) {
      if (!controller.signal.aborted) {
        setUnknown(error instanceof ApiError && error.outcomeUnknown);
        setError(error instanceof ApiError ? error.message : "Cancellation could not be completed. Try again.");
        if (error instanceof ApiError && (error.status === 409 || error.status === 404)) onConflict();
      }
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  function close() {
    if (unknown) onConflict();
    onClose();
  }

  return (
    <Dialog title={`Cancel booking for ${booking.event.name}?`} onClose={close} canClose={!pending}>
      <p className="cancellation-copy"><TriangleAlert size={20} aria-hidden="true" />
        <span>Cancelling releases {ticketLabel(booking.ticketQuantity)}. The booking will stay in your history as cancelled.</span>
      </p>
      <div className="dialog-event-summary">
        <EventCover category={booking.event.category} />
        <div><strong>{booking.event.name}</strong>
          <p className="booking-meta">{formatDateTime(booking.event.dateTime)} · {booking.event.venue}</p>
          <p>{ticketLabel(booking.ticketQuantity)} · <span className="event-price">{formatPrice(booking.totalPrice)}</span></p>
        </div>
      </div>
      <form onSubmit={submit} className="cancellation-form" aria-busy={pending}>
        {error ? <ErrorMessage>{error}</ErrorMessage> : blocked && <p className="muted">{blocked}</p>}
        {unknown && <p className="muted">The cancellation outcome is unknown. Close and refresh to check its status.</p>}
        {refreshing && <Loading label="Refreshing bookings…" />}
        <div className="dialog-actions">
          <Button variant="secondary" disabled={pending} onClick={close}>{unknown ? "Close and refresh" : "Keep booking"}</Button>
          <Button type="submit" className="admin-danger" disabled={pending || refreshing || Boolean(blocked)}>
            {pending ? "Cancelling…" : "Confirm cancellation"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
