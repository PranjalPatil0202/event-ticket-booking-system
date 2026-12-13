import { CalendarDays, MapPin, Ticket } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router-dom";
import type { Event } from "../api/contracts";
import { Button, Card } from "../components/ui";
import { formatDateTime, formatPrice, seatLabel } from "./event-format";
import { EventCover } from "./event-cover";

export function EventCard({ event, started, onBook }: { event: Event; started: boolean; onBook: () => void }) {
  const titleId = useId();

  return (
    <Card className="event-card" aria-labelledby={titleId}>
      <EventCover category={event.category} className={event.availableSeats === 0 ? "event-cover--muted" : ""} />
      <div className="event-card-heading">
        <span className="event-category">{event.category}</span>
        <h3 id={titleId} aria-label={event.name}><Link to={`/events/${encodeURIComponent(event.id)}`} aria-label={`View details for ${event.name}`}>{event.name}</Link></h3>
      </div>
      <div className="event-card-body">
        <ul className="event-meta">
          <li><CalendarDays size={17} aria-hidden="true" /><time dateTime={event.dateTime}>{formatDateTime(event.dateTime)}</time></li>
          <li><MapPin size={17} aria-hidden="true" /><span>{event.venue}</span></li>
          <li><Ticket size={17} aria-hidden="true" /><span>{started ? "Event started" : seatLabel(event.availableSeats)}</span></li>
        </ul>
        <div className="event-card-actions">
          <div><strong className="event-price">{formatPrice(event.price)}</strong><span className="event-unit"> per ticket</span></div>
          <Button disabled={started || event.availableSeats <= 0} onClick={onBook}
            aria-label={`Book tickets for ${event.name}`}>{started ? "Event started" : event.availableSeats === 0 ? "Sold out" : "Book tickets"}</Button>
        </div>
      </div>
    </Card>
  );
}
