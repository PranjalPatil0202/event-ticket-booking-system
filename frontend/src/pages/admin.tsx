import { Armchair, CalendarDays, CheckCircle2, CircleAlert, Plus, Ticket } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AdminEventActions, AdminEventCard } from "../admin/admin-event-card";
import { EventActionDialog, type EventAction } from "../admin/event-action-dialog";
import { Button, Card, EmptyState, ErrorMessage, Input, Loading } from "../components/ui";
import { formatDateTime, formatPrice, seatLabel } from "../events/event-format";
import { useEventClock } from "../events/use-event-clock";
import { useEvents } from "../events/use-events";

export function Admin() {
  const { events, loading, error, refresh } = useEvents();
  const now = useEventClock(events);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const overview = pathname === "/admin";
  const createView = pathname === "/admin/events/new";
  const seatView = pathname === "/admin/seats";
  const manageView = !overview && !createView && !seatView;
  const title = overview ? "Admin dashboard" : createView ? "Create event" : seatView ? "Manage seats" : "Manage events";
  const upcoming = events.filter((event) => Date.parse(event.dateTime) > now);
  const categories = Array.from(new Set(upcoming.map((event) => event.category))).sort();
  const [action, setAction] = useState<EventAction | null>();
  const [success, setSuccess] = useState<{ message: string; name: string }>();
  const [params, setParams] = useSearchParams();
  const requestedForm = overview || manageView ? params.get("eventForm") : null;
  const editEvent = requestedForm ? events.find((event) => event.id === requestedForm) : undefined;
  const createModal = overview && requestedForm === "create";
  const query = params.get("q") ?? "";
  const [category, setCategory] = useState("");
  const [seatStatus, setSeatStatus] = useState("");
  const [seatEventId, setSeatEventId] = useState("");
  const [formRevision, setFormRevision] = useState(0);
  const search = query.trim().toLowerCase();

  const visible = upcoming.filter((event) =>
    (!search || event.name.toLowerCase().includes(search) || event.eventCode.toLowerCase().includes(search)) &&
    (!category || category === event.category) &&
    (!seatStatus || (seatStatus === "sold-out" ? event.availableSeats === 0 : event.availableSeats > 0)));
  const target = events.find((event) => event.id === (seatEventId || upcoming[0]?.id));
  const activeAction = action?.kind === "seats"
    ? { ...action, event: events.find((event) => event.id === action.event.id) ?? action.event }
    : action;

  useEffect(() => {
    if (action !== undefined) return;
    if (editEvent) setAction({ kind: "edit", event: editEvent });
    else if (createModal) setAction({ kind: "create" });
  }, [action, editEvent, createModal]);

  function openForm(next: EventAction) {
    setAction(next);
    if (next.kind !== "create" && next.kind !== "edit") return;
    const updated = new URLSearchParams(params);
    updated.set("eventForm", next.kind === "create" ? "create" : next.event.id);
    setParams(updated, { replace: true });
  }

  function closeForm() {
    setAction(null);
    if (params.has("eventForm")) {
      const updated = new URLSearchParams(params);
      updated.delete("eventForm");
      setParams(updated, { replace: true });
    }
  }

  function finish(message: string, name: string) {
    setSuccess({ message, name });
    closeForm();
    setFormRevision((revision) => revision + 1);
    refresh();
  }

  return (
    <>
      {(createView || seatView) && <Link className="auth-back" to="/admin/events">← Back to events</Link>}
      <header className="admin-heading">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="muted">{createView ? "Add a new event to the catalogue." : seatView
            ? "Increase ticket inventory for an upcoming event."
            : "Manage upcoming events and seat inventory. Event times display in your local timezone."}</p>
        </div>
        {(overview || manageView) && <Button onClick={() => {
          if (overview) openForm({ kind: "create" });
          else navigate("/admin/events/new");
        }}><Plus size={19} aria-hidden="true" />Create event</Button>}
      </header>
      {success && <div role="status" className="booking-success">
        <CheckCircle2 size={22} aria-hidden="true" />
        <div><strong>{success.message}</strong><p>{success.name}</p></div>
        <Button variant="quiet" onClick={() => setSuccess(undefined)}>Dismiss</Button>
      </div>}
      {createView ? <EventActionDialog key={formRevision} inline action={{ kind: "create" }} started={false}
        onClose={() => navigate("/admin/events")} onSuccess={finish} onRefresh={refresh} />
        : <>
          {overview && !loading && !error && upcoming.length > 0 && <>
            <dl className="dashboard-stats admin-stats">
              <div><span className="portal-icon"><CalendarDays size={20} aria-hidden="true" /></span><dt>Upcoming events</dt><dd>{upcoming.length}</dd></div>
              <div><span className="portal-icon"><Armchair size={20} aria-hidden="true" /></span><dt>Available seats</dt><dd>{upcoming.reduce((total, event) => total + BigInt(event.availableSeats), 0n).toLocaleString()}</dd></div>
              <div><span className="portal-icon"><CircleAlert size={20} aria-hidden="true" /></span><dt>Sold-out events</dt><dd>{upcoming.filter((event) => event.availableSeats === 0).length}</dd></div>
            </dl>
            <div className="admin-overview-grid">
              <Card className="admin-overview-panel">
                <h2>Upcoming events by category</h2>
                {categories.map((item) => {
                  const count = upcoming.filter((event) => event.category === item).length;
                  return <div className="category-meter" key={item}><span>{item}</span>
                    <meter max={upcoming.length} value={count} aria-label={`${item} events`} /><strong>{count}</strong>
                  </div>;
                })}
              </Card>
              <Card className="admin-overview-panel">
                <h2>Quick actions</h2>
                <Link className="text-link" to="/admin/events">Review the event catalogue</Link>
                <Link className="text-link" to="/admin/seats">Update seat inventory</Link>
              </Card>
            </div>
          </>}
          {loading ? <Card className="event-result-state"><Loading label="Loading events…" /></Card>
            : error ? <Card className="event-result-state">
              <ErrorMessage>{error}</ErrorMessage><Button variant="secondary" onClick={refresh}>Try again</Button>
            </Card>
            : seatView && target ? <div className="manage-seats">
              <label className="field admin-event-select">
                <span>Event</span>
                <select value={target.id} onChange={(event) => setSeatEventId(event.target.value)}>
                  {events.map((event) => <option key={event.id} value={event.id}>{event.name} · {event.eventCode}</option>)}
                </select>
              </label>
              <EventActionDialog key={`${target.id}:${formRevision}`} inline action={{ kind: "seats", event: target }}
                started={Date.parse(target.dateTime) <= now} onClose={() => navigate("/admin/events")} onSuccess={finish} onRefresh={refresh} />
            </div>
            : upcoming.length === 0 ? <EmptyState icon={<CalendarDays size={28} />} title="No upcoming events"
              description={seatView ? "Create an upcoming event before adding seats." : "Create an event to make it available to attendees."} />
            : manageView ? <Card className="admin-catalogue">
              <div className="admin-table-filters">
                <Input label="Event name or code" type="search" value={query} onChange={(event) => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })} placeholder="Search events" />
                <label className="field"><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="">All categories</option>
                  {categories.map((item) => <option key={item}>{item}</option>)}
                </select></label>
                <label className="field"><span>Status</span><select value={seatStatus} onChange={(event) => setSeatStatus(event.target.value)}>
                  <option value="">All statuses</option><option value="available">Available</option><option value="sold-out">Sold out</option>
                </select></label>
              </div>
              {visible.length ? <div className="admin-table-scroll" tabIndex={0} role="region" aria-label="Upcoming events table">
                <table>
                  <thead><tr><th scope="col">Event</th><th scope="col">Category</th><th scope="col">Venue</th>
                    <th scope="col">Date and time</th><th scope="col">Price</th><th scope="col">Seats</th><th scope="col">Actions</th></tr></thead>
                  <tbody>{visible.map((event) => <tr key={event.id}>
                    <th scope="row"><strong>{event.name}</strong><small>{event.eventCode}</small></th>
                    <td>{event.category}</td><td>{event.venue}</td><td><time dateTime={event.dateTime}>{formatDateTime(event.dateTime)}</time></td>
                    <td className="event-price">{formatPrice(event.price)}</td><td><span className="table-seat-pill"><Ticket aria-hidden="true" size={15} />{seatLabel(event.availableSeats)}</span></td>
                    <td><AdminEventActions event={event} onAction={(kind) => openForm({ kind, event })} /></td>
                  </tr>)}</tbody>
                </table>
              </div> : <EmptyState icon={<CalendarDays size={28} />} title="No matching events" description="Try a different name, code, category or status." />}
              <p className="table-count" aria-live="polite">Showing {visible.length} of {upcoming.length} upcoming events</p>
            </Card>
            : <section className="event-results" aria-labelledby="admin-upcoming">
              <div className="event-section-heading"><h2 id="admin-upcoming" className="section-title">Upcoming events</h2>
                <p aria-live="polite">{upcoming.length} {upcoming.length === 1 ? "event" : "events"}</p>
              </div>
              <div className="admin-event-grid">{upcoming.map((event) => <AdminEventCard key={event.id} event={event}
                onAction={(kind) => openForm({ kind, event })} />)}</div>
            </section>}
        </>}
      {activeAction && <EventActionDialog key={activeAction.kind === "create" ? "create" : `${activeAction.kind}:${activeAction.event.id}`}
        action={activeAction} started={activeAction.kind !== "create" && Date.parse(activeAction.event.dateTime) <= now}
        onClose={closeForm} onRefresh={refresh} onSuccess={finish} />}
    </>
  );
}
