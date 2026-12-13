import { CalendarDays, MapPin, Pencil, Plus, Ticket, Trash2 } from "lucide-react";
import { useId } from "react";
import type { Event } from "../api/contracts";
import { Button } from "../components/ui";
import { formatDateTime, formatPrice, seatLabel } from "../events/event-format";
import { EventCover } from "../events/event-cover";

type EventActions = { event: Event; onAction: (kind: "edit" | "seats" | "delete") => void };

export function AdminEventCard({ event, onAction }: EventActions) {
  const title = useId();

  return (
    <article className="card admin-event-card" aria-labelledby={title}>
      <EventCover category={event.category} className="admin-card-cover" />
      <header className="admin-event-heading">
        <span className="event-category">{event.category}</span>
        <span className="admin-event-code">{event.eventCode}</span>
        <h3 id={title}>{event.name}</h3>
      </header>
      <ul className="event-meta admin-event-meta">
        <li><CalendarDays size={17} aria-hidden="true" /><time dateTime={event.dateTime}>{formatDateTime(event.dateTime)}</time></li>
        <li><MapPin size={17} aria-hidden="true" /><span>{event.venue}</span></li>
        <li><Ticket size={17} aria-hidden="true" /><span>{seatLabel(event.availableSeats)}</span></li>
        <li><strong className="event-price">{formatPrice(event.price)}</strong><span className="event-unit">per ticket</span></li>
      </ul>
      <footer className="admin-card-actions"><AdminEventActions event={event} onAction={onAction} /></footer>
    </article>
  );
}

export function AdminEventActions({ event, onAction }: EventActions) {
  return (
    <div className="admin-event-actions">
        <Button variant="secondary" onClick={() => onAction("edit")} aria-label={`Edit ${event.name}`}>
          <Pencil size={16} aria-hidden="true" />Edit
        </Button>
        <Button variant="secondary" onClick={() => onAction("seats")} aria-label={`Add seats to ${event.name}`}>
          <Plus size={16} aria-hidden="true" />Add seats
        </Button>
        <Button variant="quiet" onClick={() => onAction("delete")} aria-label={`Delete ${event.name}`}>
          <Trash2 size={16} aria-hidden="true" />Delete
        </Button>
    </div>
  );
}
