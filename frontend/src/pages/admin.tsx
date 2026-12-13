import { CalendarDays, CheckCircle2, Plus } from "lucide-react";
import { useState } from "react";
import { AdminEventCard } from "../admin/admin-event-card";
import { EventActionDialog, type EventAction } from "../admin/event-action-dialog";
import { Button, Card, EmptyState, ErrorMessage, Loading } from "../components/ui";
import { useEventClock } from "../events/use-event-clock";
import { useEvents } from "../events/use-events";

export function Admin() {
  const { events, loading, error, refresh } = useEvents();
  const now = useEventClock(events);
  const upcoming = events.filter((event) => Date.parse(event.dateTime) > now);
  const [action, setAction] = useState<EventAction | null>(null);
  const [success, setSuccess] = useState<{ message: string; name: string }>();

  const activeAction = action?.kind === "seats"
    ? { ...action, event: events.find((event) => event.id === action.event.id) ?? action.event }
    : action;

  return (
    <>
      <header className="admin-heading">
        <div>
          <h1 className="page-title">Admin dashboard</h1>
          <p className="muted">Create and manage upcoming events. Event times display in your local timezone.</p>
        </div>
        <Button onClick={() => setAction({ kind: "create" })}><Plus size={19} aria-hidden="true" />Create event</Button>
      </header>
      {success && <div role="status" className="booking-success">
        <CheckCircle2 size={22} aria-hidden="true" />
        <div><strong>{success.message}</strong><p>{success.name}</p></div>
        <Button variant="quiet" onClick={() => setSuccess(undefined)}>Dismiss</Button>
      </div>}
      <section className="event-results" aria-labelledby="admin-upcoming">
        <div className="event-section-heading">
          <h2 id="admin-upcoming" className="section-title">Upcoming events</h2>
          {!loading && !error && upcoming.length > 0 && (
            <p aria-live="polite">{upcoming.length} {upcoming.length === 1 ? "event" : "events"}</p>
          )}
        </div>
        {loading ? <Card className="event-result-state"><Loading label="Loading events…" /></Card>
          : error ? <Card className="event-result-state">
            <ErrorMessage>{error}</ErrorMessage>
            <Button variant="secondary" onClick={refresh}>Try again</Button>
          </Card>
          : upcoming.length > 0 ? <div className="admin-event-grid">
            {upcoming.map((event) => <AdminEventCard key={event.id} event={event}
              onAction={(kind) => setAction({ kind, event })} />)}
          </div>
          : <EmptyState icon={<CalendarDays size={28} />} title="No upcoming events"
            description="Create an event to make it available to attendees." />}
      </section>
      {activeAction && <EventActionDialog action={activeAction}
        started={activeAction.kind !== "create" && Date.parse(activeAction.event.dateTime) <= now}
        onClose={() => setAction(null)} onRefresh={refresh}
        onSuccess={(message, name) => { setSuccess({ message, name }); setAction(null); refresh(); }} />}
    </>
  );
}
