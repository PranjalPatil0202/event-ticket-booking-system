import { ArrowRight, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, type RequestOptions } from "../api/client";
import { beginIntent, finishIntent, pendingIntent } from "../api/mutation-intent";
import type { Event } from "../api/contracts";
import { useSession } from "../auth/session";
import { Button, Card, Dialog, ErrorMessage, Input } from "../components/ui";
import { browserTimezone, formatDateTime, seatLabel } from "../events/event-format";
import { EventFields, parseEventForm, parseLocalStart, parseSeats, type EventFieldErrors } from "./event-form";
import { readEventDraft, readEventDraftValues, removeEventDraft, saveEventDraft } from "./event-drafts";

export type EventAction = { kind: "create" } | { kind: "edit" | "delete" | "seats"; event: Event };

const labels = {
  create: { submit: "Create event", busy: "Creating…", success: "Event created" },
  edit: { submit: "Save changes", busy: "Saving…", success: "Event updated" },
  delete: { submit: "Delete event", busy: "Deleting…", success: "Event deleted" },
  seats: { submit: "Add seats", busy: "Adding seats…", success: "Seats added" },
};
const protectedFields = "Only descriptive fields can change after bookings exist.";

function actionTitle(action: EventAction) {
  if (action.kind === "create") return "Create event";
  if (action.kind === "edit") return `Edit ${action.event.name}`;
  if (action.kind === "delete") return `Delete ${action.event.name}?`;
  return `Add seats to ${action.event.name}`;
}

export function EventActionDialog({ action, started, onClose, onSuccess, onRefresh, inline = false }: {
  action: EventAction;
  started: boolean;
  inline?: boolean;
  onClose: () => void;
  onSuccess: (message: string, name: string) => void;
  onRefresh: () => void;
}) {
  const { authenticatedRequest, session } = useSession();
  const attempt = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<EventFieldErrors>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const { kind } = action;
  const event = kind === "create" ? undefined : action.event;
  const owner = session?.user.id;
  const draftScope = kind === "create" ? "create" : kind === "edit" ? `edit:${action.event.id}` : undefined;
  const [draft] = useState(() => owner && draftScope ? readEventDraft(owner, draftScope) : undefined);
  const version = draft?.version ?? event?.updatedAt;
  const originalStart = draft?.startInstant ?? event?.dateTime;
  const staleDraft = kind === "edit" && Boolean(draft) && version !== event?.updatedAt;
  const label = labels[kind];
  const scope = session?.user.id + ":add-seats:" + event?.id;
  const [retrySeats, setRetrySeats] = useState(() => kind === "seats" ? pendingIntent(scope)?.quantity : undefined);
  const [blocked, setBlocked] = useState(false);
  const [seatInput, setSeatInput] = useState(() => retrySeats === undefined ? "" : String(retrySeats));
  const seatQuantity = retrySeats ?? parseSeats(seatInput, 1);

  useEffect(() => () => attempt.current?.abort(), []);

  useEffect(() => {
    if (Object.keys(errors).length) formRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
  }, [errors]);

  function saveDraft(form: HTMLFormElement, category?: string) {
    if (!owner || !draftScope) return;
    const values = readEventDraftValues(new FormData(form));
    if (category !== undefined) values.category = category;
    saveEventDraft(owner, draftScope, {
      values,
      version,
      timeZone: browserTimezone(),
      startInstant: parseLocalStart(values.dateTime, originalStart)?.toISOString(),
    });
  }

  function clearDraft() {
    if (owner && draftScope) removeEventDraft(owner, draftScope);
  }

  function cancelAction() {
    clearDraft();
    onClose();
  }

  async function submit(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    if (attempt.current || blocked || staleDraft || (started && retrySeats === undefined)) return;
    if (retrySeats === undefined && event && Date.parse(event.dateTime) <= Date.now()) {
      setError("Event has already started.");
      return;
    }

    const form = new FormData(submission.currentTarget);
    const eventPath: `/${string}` = event ? `/events/${encodeURIComponent(event.id)}` : "/events";
    const options: Omit<RequestOptions, "token"> = { method: "POST" };
    let path = eventPath;
    let receipt: { key: string; seats: number } | undefined;
    setError("");
    setErrors({});

    if (kind === "delete") {
      options.method = "DELETE";
    } else if (kind === "seats") {
      const seats = retrySeats ?? parseSeats(String(form.get("seats") ?? "").trim(), 1);
      if (seats === null) {
        setErrors({ seats: "Enter a whole number of seats from 1 to 2,147,483,647." });
        return;
      }
      path = `${eventPath}/add-seats`;
      options.json = { seats };
      receipt = { key: beginIntent(scope, seats), seats };
      options.headers = { "Idempotency-Key": receipt.key };
    } else {
      const { data, errors } = parseEventForm(form, originalStart);
      if (!data) {
        setErrors(errors);
        return;
      }
      options.method = kind === "edit" ? "PUT" : "POST";
      options.json = data;
      if (kind === "edit" && version) options.headers = { "If-Match": JSON.stringify(version) };
    }

    const controller = new AbortController();
    attempt.current = controller;
    setPending(true);
    try {
      const result = await authenticatedRequest<Event | undefined>(path, { ...options, signal: controller.signal });
      if (receipt) finishIntent(scope, receipt.key);
      if (!controller.signal.aborted) {
        clearDraft();
        onSuccess(label.success, result?.name ?? event?.name ?? "Event");
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const uncertain = error instanceof ApiError && error.outcomeUnknown;
        if (receipt && !uncertain) finishIntent(scope, receipt.key);
        setRetrySeats(uncertain ? receipt?.seats : undefined);
        setBlocked((uncertain && !receipt) || (error instanceof ApiError && error.status === 412));
        setError(uncertain
          ? receipt
            ? "The seat increase outcome is unknown. Retry the same increase safely."
            : "The operation outcome is unknown. Close this dialog and check the refreshed event list."
          : error instanceof ApiError ? error.message : "The event could not be updated. Try again.");
        if (error instanceof ApiError && (uncertain || [404, 409, 412].includes(error.status ?? 0))) onRefresh();
      }
    } finally {
      attempt.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  const form = (
      <form ref={formRef} className="admin-event-form" onSubmit={submit} noValidate aria-busy={pending}
        onChange={draftScope ? (change) => saveDraft(change.currentTarget) : undefined}>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {staleDraft && <ErrorMessage>The event changed since this draft was saved. Copy any values you want to keep, then cancel and reopen the event.</ErrorMessage>}
        {blocked && error === "This event changed since you opened it." && <p className="muted">The list has been refreshed. Close this form and reopen the event to review the current values.</p>}
        {error === protectedFields && <p className="muted">Keep the event code, start time, ticket price and available seats at their current values.</p>}
        {started && error !== "Event has already started." && <p className="muted">Event has already started.</p>}
        <fieldset disabled={pending || started || blocked || retrySeats !== undefined} className="grid gap-3">
          {(kind === "create" || kind === "edit") && <EventFields event={event} errors={errors} draft={draft}
            onCategorySelect={(category) => { if (formRef.current) saveDraft(formRef.current, category); }} />}
          {kind === "delete" && <>
            <p className="cancellation-copy"><Trash2 aria-hidden="true" size={20} />
              <span>Deleting this event removes it from upcoming listings. Events with booking history cannot be deleted.</span>
            </p>
            <dl className="delete-event-summary">
              <div><dt>Event code</dt><dd>{action.event.eventCode}</dd></div>
              <div><dt>Local date and time</dt><dd>{formatDateTime(action.event.dateTime)}</dd></div>
              <div><dt>Seats available</dt><dd>{action.event.availableSeats}</dd></div>
            </dl>
          </>}
          {kind === "seats" && <>
            <p className="muted">{seatLabel(action.event.availableSeats)}</p>
            <Input name="seats" label="Seats to add" inputMode="numeric" value={seatInput}
              onChange={(event) => setSeatInput(event.target.value)} error={errors.seats} required />
            <div className="seat-presets" role="group" aria-label="Seat presets">
              {[25, 50, 100].map((preset) => <Button key={preset} variant="secondary"
                onClick={() => setSeatInput(String(preset))}>+{preset}</Button>)}
            </div>
            <div className="inventory-preview">
              <div><span>Seats now</span><strong>{action.event.availableSeats.toLocaleString()}</strong></div>
              <ArrowRight size={20} aria-hidden="true" />
              <div><span>After update</span><output aria-label="Seats after update">
                {seatQuantity === null ? "—" : (BigInt(action.event.availableSeats) + BigInt(seatQuantity)).toLocaleString()}
              </output></div>
            </div>
          </>}
        </fieldset>
        <div className="dialog-actions">
          <Button variant="secondary" onClick={cancelAction} disabled={pending}>Cancel</Button>
          <Button type="submit" disabled={pending || blocked || staleDraft || (started && retrySeats === undefined)} className={kind === "delete" ? "admin-danger" : undefined}>
            {pending ? label.busy : label.submit}
          </Button>
        </div>
      </form>
  );

  if (inline) return <Card className="admin-inline-form">{form}</Card>;

  return (
    <Dialog title={actionTitle(action)} onClose={cancelAction} canClose={!pending}
      className={kind === "edit" || kind === "create" ? "admin-edit-dialog" : undefined}>
      {form}
    </Dialog>
  );
}
