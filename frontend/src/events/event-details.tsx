import { ArrowLeft, CalendarDays, Check, MapPin, Ticket } from "lucide-react";
import { Link } from "react-router-dom";
import type { Event } from "../api/contracts";
import { Button, Card } from "../components/ui";
import { EventCover } from "./event-cover";
import { formatDateTime, formatPrice, seatLabel } from "./event-format";

export function EventDetails({ event, started, onBook }: { event: Event; started: boolean; onBook: () => void }) {
  return (
    <div className="event-details">
      <Link className="auth-back" to="/events"><ArrowLeft size={18} aria-hidden="true" />Back to events</Link>
      <EventCover category={event.category} className="event-cover--banner" />
      <div className="event-details-grid">
        <div>
          <header className="portal-heading">
            <p className="event-details-tags"><span className="auth-role">{event.category}</span><span className="event-code-tag">{event.eventCode}</span></p>
            <h1 className="page-title">{event.name}</h1>
          </header>
          <dl className="event-details-meta">
            <div><CalendarDays aria-hidden="true" /><dt>Local date and time</dt><dd><time dateTime={event.dateTime}>{formatDateTime(event.dateTime)}</time></dd></div>
            <div><MapPin aria-hidden="true" /><dt>Venue</dt><dd>{event.venue}</dd></div>
            <div><Ticket aria-hidden="true" /><dt>Availability</dt><dd>{started ? "Event started" : seatLabel(event.availableSeats)}</dd></div>
          </dl>
          <Card className="event-policy">
            <h2>Good to know</h2>
            <ul>
              <li><Check aria-hidden="true" />Your booking is confirmed immediately.</li>
              <li><Check aria-hidden="true" />You can cancel before the event starts.</li>
              <li><Check aria-hidden="true" />Your booking keeps its original total.</li>
            </ul>
          </Card>
        </div>
        <Card className="event-booking-aside">
          <p><strong className="event-price">{formatPrice(event.price)}</strong> <span className="muted">per ticket</span></p>
          <Button disabled={started || event.availableSeats === 0} onClick={onBook}
            aria-label={`Book tickets for ${event.name}`}>{started ? "Event started" : event.availableSeats === 0 ? "Sold out" : "Book tickets"}</Button>
        </Card>
      </div>
    </div>
  );
}
