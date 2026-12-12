import { ArrowRight, CalendarDays, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import type { Booking, Event } from "../api/contracts";
import { useSession } from "../auth/session";
import { Button, Card, Dialog, EmptyState, ErrorMessage, Loading, buttonClass } from "../components/ui";
import { BookingDialog } from "../events/booking-dialog";
import { EventCard } from "../events/event-card";
import { EventFilters } from "../events/event-filters";
import { formatPrice } from "../events/event-format";
import { useEventClock } from "../events/use-event-clock";
import { useEvents } from "../events/use-events";

export function Dashboard() {
  const { session } = useSession();
  const { events, loading, error, filtering, findEvents, refresh } = useEvents();
  const now = useEventClock(events);
  const [guideOpen, setGuideOpen] = useState(false);
  const [selected, setSelected] = useState<Event | null>(null);
  const [confirmed, setConfirmed] = useState<{ booking: Booking; eventName: string }>();
  const latest = selected ? events.find((event) => event.id === selected.id) : undefined;
  const activeEvent = latest ?? selected;

  function confirm(booking: Booking, eventName: string) {
    setConfirmed({ booking, eventName });
    setSelected(null);
    refresh();
  }

  return (
    <>
      <section className="hero dashboard-hero" aria-labelledby="dashboard-title">
        <div className="hero-content">
          <p className="hero-welcome">Welcome, {session?.user.name}</p>
          <h1 id="dashboard-title">Discover <span>events</span></h1>
          <p>Find your next live experience, from the front row to your favorite local venue.</p>
          <div className="flex flex-wrap items-center gap-3">
            <a className={buttonClass()} href="#upcoming">Explore events <ArrowRight size={17} aria-hidden="true" /></a>
            <Button variant="secondary" onClick={() => setGuideOpen(true)}>How it works</Button>
          </div>
        </div>
      </section>
      <section className="upcoming" id="upcoming" aria-labelledby="upcoming-title">
        <div className="event-section-heading">
          <h2 id="upcoming-title" className="section-title">Upcoming events</h2>
          {!loading && !error && events.length > 0 && (
            <p aria-live="polite">{events.length} {events.length === 1 ? "event" : "events"}</p>
          )}
        </div>
        <EventFilters onApply={findEvents} />
        {confirmed && (
          <div role="status" className="booking-success">
            <CheckCircle2 size={22} aria-hidden="true" />
            <div><strong>Booking confirmed</strong>
              <p>{confirmed.booking.ticketQuantity} {confirmed.booking.ticketQuantity === 1 ? "ticket" : "tickets"} confirmed for {confirmed.eventName}. Total {formatPrice(confirmed.booking.totalPrice)}.</p>
            </div>
            <Button variant="quiet" onClick={() => setConfirmed(undefined)}>Dismiss</Button>
          </div>
        )}
        <div className="event-results" aria-busy={loading}>
          {loading ? <Card className="event-result-state"><Loading label="Loading events…" /></Card>
            : error ? <Card className="event-result-state">
              <ErrorMessage>{error}</ErrorMessage>
              <Button variant="secondary" onClick={refresh}>Try again</Button>
            </Card>
            : events.length ? (
              <div className="event-grid">
                {events.map((event) => (
                  <EventCard key={event.id} event={event} started={Date.parse(event.dateTime) <= now}
                    onBook={() => setSelected(event)} />
                ))}
              </div>
            ) : <EmptyState icon={<CalendarDays size={29} />}
              title={filtering ? "No matching events" : "No upcoming events"}
              description={filtering ? "Try changing or resetting your filters." : "Check back for newly scheduled events."} />}
        </div>
      </section>
      {activeEvent && <BookingDialog key={activeEvent.id} event={activeEvent}
        started={Date.parse(activeEvent.dateTime) <= now} refreshing={loading} availabilityUnknown={!latest}
        onClose={() => setSelected(null)} onBooked={(booking) => confirm(booking, activeEvent.name)} onConflict={refresh} />}
      {guideOpen && (
        <Dialog title="How Encore works" onClose={() => setGuideOpen(false)}>
          <ol className="guide-list">
            <li>Filter by venue, category, date or price to find an event.</li>
            <li>Choose a ticket quantity and review your estimated total.</li>
            <li>Confirm your booking. The final price and seat availability come from the server.</li>
          </ol>
        </Dialog>
      )}
    </>
  );
}
