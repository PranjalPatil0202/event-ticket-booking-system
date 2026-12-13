import { ArrowRight, CalendarDays, CheckCircle2, Ticket } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { Booking, Event } from "../api/contracts";
import { useSession } from "../auth/session";
import { Button, Card, Dialog, EmptyState, ErrorMessage, Loading, buttonClass } from "../components/ui";
import { BookingDialog } from "../events/booking-dialog";
import { EventCard } from "../events/event-card";
import { EventCover } from "../events/event-cover";
import { EventDetails } from "../events/event-details";
import { EventFilters } from "../events/event-filters";
import { formatDateTime, formatPrice } from "../events/event-format";
import { useEventClock } from "../events/use-event-clock";
import { useEvents } from "../events/use-events";

export function Dashboard({ explore = false, initialName = "" }: { explore?: boolean; initialName?: string }) {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const { session } = useSession();
  const { events, loading, error, filtering, findEvents, refresh } = useEvents(
    initialName ? new URLSearchParams({ name: initialName }).toString() : "",
  );
  const now = useEventClock(events);
  const [guideOpen, setGuideOpen] = useState(false);
  const [selected, setSelected] = useState<Event | null>(null);
  const [confirmed, setConfirmed] = useState<{ booking: Booking; event: Event }>();
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [categoryShortcut, setCategoryShortcut] = useState({ category: "", revision: 0 });
  const latest = selected ? events.find((event) => event.id === selected.id) : undefined;
  const activeEvent = latest ?? selected;
  const detail = eventId ? events.find((event) => event.id === eventId) : undefined;
  const visibleUpcoming = events.filter((event) => Date.parse(event.dateTime) > now);
  const featured = !filtering ? visibleUpcoming.find((event) => event.availableSeats > 0) : undefined;
  const categories = useMemo(() => Array.from(new Set(events.map(({ category }) => category))).sort(), [events]);

  function confirm(booking: Booking, event: Event) {
    setConfirmed({ booking, event });
    setSelected(null);
    refresh();
  }

  function browseCategory(category: string) {
    setCategoryShortcut(({ revision }) => ({ category, revision: revision + 1 }));
    findEvents(new URLSearchParams({ category }).toString());
  }

  function resetFilters() {
    setCategoryShortcut(({ revision }) => ({ category: "", revision: revision + 1 }));
    if (initialName) navigate("/events", { replace: true });
    else findEvents("");
  }

  return (
    <>
      {!eventId && <header className="portal-heading">
        {!explore && <p className="dashboard-welcome">Welcome, {session?.user.name}</p>}
        <h1 id="dashboard-title" className="page-title">{explore ? "Explore events" : "Discover events"}</h1>
        <p className="muted">{explore ? "Find your next event by name, venue, category, date or price." : "Find your next live experience."}</p>
      </header>}
      {!explore && <>
        <Card className="dashboard-hero">
          <div className="hero-content">
            <span className="auth-role">{featured ? "Next available event" : "Discover. Book. Experience."}</span>
            {featured && <Link className="feature-title" to={`/events/${encodeURIComponent(featured.id)}`}>{featured.name}</Link>}
            <div className="hero-actions">
              <Link className={buttonClass()} to="/events">Explore all events <ArrowRight size={17} aria-hidden="true" /></Link>
              <Button variant="secondary" onClick={() => setGuideOpen(true)}>How it works</Button>
            </div>
          </div>
          <EventCover category={featured?.category ?? "concert"} className="hero-art" />
        </Card>
        {!loading && !error && <dl className="dashboard-stats">
          <div><span className="portal-icon"><CalendarDays size={20} aria-hidden="true" /></span><dt>Upcoming events</dt><dd>{visibleUpcoming.length}</dd></div>
          <div><span className="portal-icon"><Ticket size={20} aria-hidden="true" /></span><dt>Available seats</dt><dd>{visibleUpcoming.reduce((total, event) => total + BigInt(event.availableSeats), 0n).toLocaleString()}</dd></div>
          <div><span className="portal-icon"><Ticket size={20} aria-hidden="true" /></span><dt>Sold out</dt><dd>{visibleUpcoming.filter((event) => event.availableSeats === 0).length}</dd></div>
        </dl>}
      </>}
      {!eventId && !filtering && categories.length > 0 && <section className="category-section">
        <h2>Browse by category</h2>
        <div className="category-shortcuts">
          {categories.map((category) => <Button variant="secondary" key={category} onClick={() => browseCategory(category)}
            aria-label={`Browse ${category} events`}><Ticket size={17} aria-hidden="true" />{category}</Button>)}
        </div>
      </section>}
      {confirmed && <div role="status" className="booking-success">
        <CheckCircle2 size={22} aria-hidden="true" />
        <div><strong>Booking confirmed</strong>
          <p>{confirmed.booking.ticketQuantity} {confirmed.booking.ticketQuantity === 1 ? "ticket" : "tickets"} confirmed for {confirmed.event.name}. Total {formatPrice(confirmed.booking.totalPrice)}.</p>
        </div>
        <Button variant="secondary" onClick={() => setReceiptOpen(true)}>View booking confirmation</Button>
        <Button variant="quiet" onClick={() => setConfirmed(undefined)}>Dismiss</Button>
      </div>}
      {eventId ? <div className="event-results" aria-busy={loading}>
        {loading ? <Loading label="Loading events…" /> : error ? <>
          <ErrorMessage>{error}</ErrorMessage><Button variant="secondary" onClick={refresh}>Try again</Button>
        </> : detail ? <EventDetails event={detail} started={Date.parse(detail.dateTime) <= now} onBook={() => setSelected(detail)} />
          : <EmptyState icon={<CalendarDays size={29} />} title="Event unavailable" description="This event is no longer in the upcoming catalogue.">
            <Link className={buttonClass()} to="/events">Back to events</Link>
          </EmptyState>}
      </div> : <section className="upcoming" id="upcoming" aria-labelledby="upcoming-title">
        <div className="event-section-heading">
          <h2 id="upcoming-title" className="section-title">Upcoming events</h2>
          {!loading && !error && events.length > 0 && (
            <p aria-live="polite">{events.length} {events.length === 1 ? "event" : "events"}</p>
          )}
        </div>
        <EventFilters key={categoryShortcut.revision} initialCategory={categoryShortcut.category}
          initialName={initialName} onApply={findEvents} onReset={resetFilters} />
        <div className="event-results" aria-busy={loading}>
          {loading ? <Card className="event-result-state"><Loading label="Loading events…" /></Card>
            : error ? <Card className="event-result-state">
              <ErrorMessage>{error}</ErrorMessage><Button variant="secondary" onClick={refresh}>Try again</Button>
            </Card>
            : events.length ? <div className="event-grid">
              {events.map((event) => <EventCard key={event.id} event={event}
                started={Date.parse(event.dateTime) <= now} onBook={() => setSelected(event)} />)}
            </div> : <EmptyState icon={<CalendarDays size={29} />}
              title={filtering ? "No matching events" : "No upcoming events"}
              description={filtering ? "Try changing or resetting your filters." : "Check back for newly scheduled events."} />}
        </div>
      </section>}
      {activeEvent && <BookingDialog key={activeEvent.id} event={activeEvent}
        started={Date.parse(activeEvent.dateTime) <= now} refreshing={loading} availabilityUnknown={!latest}
        onClose={() => setSelected(null)} onBooked={(booking) => confirm(booking, activeEvent)} onConflict={refresh} />}
      {receiptOpen && confirmed && <Dialog title="Booking confirmed" onClose={() => setReceiptOpen(false)} className="receipt-dialog">
        <CheckCircle2 size={36} className="receipt-icon" aria-hidden="true" />
        <p className="muted">Your tickets are ready.</p>
        <div className="receipt-stub">
          <div>
            <small className="muted">Booking {confirmed.booking.id}</small>
            <strong>{confirmed.event.name}</strong>
            <p>{formatDateTime(confirmed.event.dateTime)} · {confirmed.event.venue}</p>
          </div>
          <div><span>{confirmed.booking.ticketQuantity} {confirmed.booking.ticketQuantity === 1 ? "ticket" : "tickets"}</span>
            <strong className="event-price">{formatPrice(confirmed.booking.totalPrice)}</strong></div>
        </div>
        <div className="dialog-actions">
          <Button variant="secondary" onClick={() => setReceiptOpen(false)}>Explore more events</Button>
          <Link className={buttonClass()} to="/bookings">View my bookings</Link>
        </div>
      </Dialog>}
      {guideOpen && <Dialog title="How Eventora works" onClose={() => setGuideOpen(false)}>
        <ol className="guide-list">
          <li>Filter by venue, category, date or price to find an event.</li>
          <li>Choose a ticket quantity and review your estimated total.</li>
          <li>Confirm your booking. The final price and seat availability come from the server.</li>
        </ol>
      </Dialog>}
    </>
  );
}
