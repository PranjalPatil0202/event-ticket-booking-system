import { CheckCircle2, TicketCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { PersonalBooking } from "../api/contracts";
import { BookingCard } from "../bookings/booking-card";
import { CancellationDialog } from "../bookings/cancellation-dialog";
import { cancellationBlock, ticketLabel } from "../bookings/cancellation";
import { useBookingHistory } from "../bookings/use-booking-history";
import { Button, Card, EmptyState, ErrorMessage, Loading, buttonClass } from "../components/ui";
import { useEventClock } from "../events/use-event-clock";

const bookingViews = ["All", "Upcoming", "Past", "Cancelled"] as const;

export function Bookings() {
  const { bookings, loading, error, refresh } = useBookingHistory();
  const events = useMemo(() => bookings.map(({ event }) => event), [bookings]);
  const now = useEventClock(events);
  const [view, setView] = useState<(typeof bookingViews)[number]>("All");
  const [selected, setSelected] = useState<PersonalBooking | null>(null);
  const [cancelled, setCancelled] = useState<{ name: string; quantity: number }>();
  const latest = selected ? bookings.find((booking) => booking.id === selected.id) : undefined;
  const active = latest ?? selected;
  const groups = {
    All: bookings,
    Upcoming: bookings.filter(({ event, status }) => status === "CONFIRMED" && Date.parse(event.dateTime) > now),
    Past: bookings.filter(({ event, status }) => status === "CONFIRMED" && Date.parse(event.dateTime) <= now),
    Cancelled: bookings.filter(({ status }) => status === "CANCELLED"),
  };

  return (
    <>
      <header className="booking-page-heading">
        <h1 className="page-title">My bookings</h1>
        <p className="muted">Your upcoming tickets and booking history. Dates display in your local timezone.</p>
      </header>
      {cancelled && <div role="status" className="booking-success">
        <CheckCircle2 size={22} aria-hidden="true" />
        <div>
          <strong>Booking cancelled</strong>
          <p>{ticketLabel(cancelled.quantity)} released for {cancelled.name}.</p>
        </div>
        <Button variant="quiet" onClick={() => setCancelled(undefined)}>Dismiss</Button>
      </div>}
      <div className="event-results">
        {loading ? <Card className="event-result-state"><Loading label="Loading bookings…" /></Card>
          : error ? <Card className="event-result-state">
            <ErrorMessage>{error}</ErrorMessage>
            <Button variant="secondary" onClick={refresh}>Try again</Button>
          </Card>
          : bookings.length ? <>
            <div className="booking-tabs" role="group" aria-label="Filter booking history">
              {bookingViews.map((option) => <Button key={option} variant="quiet" aria-pressed={view === option}
                onClick={() => setView(option)}>{option} ({groups[option].length})</Button>)}
            </div>
            {groups[view].length ? <div className="booking-history-grid">
              {groups[view].map((booking) => <BookingCard key={booking.id} booking={booking}
                blocked={cancellationBlock(booking, now)} onCancel={() => setSelected(booking)} />)}
            </div> : <EmptyState icon={<TicketCheck size={28} />} title={`No ${view.toLowerCase()} bookings`}
              description="Choose another filter to view your other bookings." />}
          </>
          : <EmptyState icon={<TicketCheck size={28} />} title="No bookings yet"
            description="Tickets you book will appear here.">
            <Link to="/dashboard" className={buttonClass()}>Discover events</Link>
          </EmptyState>}
      </div>
      {active && <CancellationDialog key={active.id} booking={active} refreshing={loading}
        blocked={error ? "Booking status could not be refreshed." : latest ? cancellationBlock(latest, now) : "This booking is no longer available."}
        onClose={() => setSelected(null)} onConflict={refresh}
        onCancelled={(booking) => {
          setCancelled({ name: active.event.name, quantity: booking.ticketQuantity });
          setSelected(null);
          refresh();
        }} />}
    </>
  );
}
