import { MapPin } from "lucide-react";
import { useId } from "react";
import type { PersonalBooking } from "../api/contracts";
import { Button } from "../components/ui";
import { formatDateTime, formatPrice } from "../events/event-format";
import { ticketLabel } from "./cancellation";
import { EventCover } from "../events/event-cover";

export function BookingCard({ booking, blocked, onCancel }: {
  booking: PersonalBooking;
  blocked?: string;
  onCancel: () => void;
}) {
  const titleId = useId();
  const reasonId = useId();
  const { event, status } = booking;

  return (
    <article className="card booking-history-card" aria-labelledby={titleId}>
      <EventCover category={event.category} className="booking-cover" />
      <header className="booking-card-heading">
        <span className="event-category">{event.category}</span>
        <span className={`booking-status booking-status--${status.toLowerCase()}`}>
          {status === "CONFIRMED" ? "Confirmed" : "Cancelled"}
        </span>
        <h2 id={titleId}>{event.name}</h2>
        <p><MapPin size={16} aria-hidden="true" />{event.venue}</p>
      </header>
      <dl className="booking-card-details">
        <div><dt>Event date</dt><dd><time dateTime={event.dateTime}>{formatDateTime(event.dateTime)}</time></dd></div>
        <div><dt>Booked on</dt><dd><time dateTime={booking.bookedAt}>{formatDateTime(booking.bookedAt)}</time></dd></div>
        <div><dt>Quantity</dt><dd>{ticketLabel(booking.ticketQuantity)}</dd></div>
        <div><dt>Original total</dt><dd className="event-price">{formatPrice(booking.totalPrice)}</dd></div>
      </dl>
      <footer className="booking-card-footer">
        <Button variant="secondary" disabled={Boolean(blocked)} aria-describedby={blocked ? reasonId : undefined}
          aria-label={`Cancel booking for ${event.name}`} onClick={onCancel}>Cancel booking</Button>
        {blocked && <p id={reasonId}>{blocked}</p>}
      </footer>
    </article>
  );
}
