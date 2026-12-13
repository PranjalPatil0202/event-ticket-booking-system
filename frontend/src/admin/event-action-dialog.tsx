import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, type RequestOptions } from "../api/client";
import { beginIntent, finishIntent, pendingIntent } from "../api/mutation-intent";
import type { Event } from "../api/contracts";
import { useSession } from "../auth/session";
import { Button, Dialog, ErrorMessage, Input } from "../components/ui";
import { seatLabel } from "../events/event-format";
import { EventFields, parseEventForm, parseSeats, type EventFieldErrors } from "./event-form";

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

export function EventActionDialog({ action, started, onClose, onSuccess, onRefresh }: {
  action: EventAction;
  started: boolean;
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
  const label = labels[kind];
  const scope = session?.user.id + ":add-seats:" + event?.id;
  const [retrySeats, setRetrySeats] = useState(() => kind === "seats" ? pendingIntent(scope)?.quantity : undefined);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => () => attempt.current?.abort(), []);

  useEffect(() => {
    if (Object.keys(errors).length) formRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
  }, [errors]);

  async function submit(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    if (attempt.current || blocked || (started && retrySeats === undefined)) return;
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
      const { data, errors } = parseEventForm(form);
      if (!data) {
        setErrors(errors);
        return;
      }
      options.method = kind === "edit" ? "PUT" : "POST";
      options.json = data;
      if (kind === "edit" && event) options.headers = { "If-Match": JSON.stringify(event.updatedAt) };
    }

    const controller = new AbortController();
    attempt.current = controller;
    setPending(true);
    try {
      const result = await authenticatedRequest<Event | undefined>(path, { ...options, signal: controller.signal });
      if (receipt) finishIntent(scope, receipt.key);
      if (!controller.signal.aborted) onSuccess(label.success, result?.name ?? event?.name ?? "Event");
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

  return (
    <Dialog title={actionTitle(action)} onClose={onClose} canClose={!pending}
      className={kind === "edit" || kind === "create" ? "admin-edit-dialog" : undefined}>
      <form ref={formRef} className="admin-event-form" onSubmit={submit} noValidate aria-busy={pending}>
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {blocked && error === "This event changed since you opened it." && <p className="muted">The list has been refreshed. Close this form and reopen the event to review the current values.</p>}
        {error === protectedFields && <p className="muted">Keep the event code, start time, ticket price and available seats at their current values.</p>}
        {started && error !== "Event has already started." && <p className="muted">Event has already started.</p>}
        <fieldset disabled={pending || started || blocked || retrySeats !== undefined} className="grid gap-3">
          {(kind === "create" || kind === "edit") && <EventFields event={event} errors={errors} />}
          {kind === "delete" && <p className="muted">Deleting this event removes it from upcoming listings. Events with booking history cannot be deleted.</p>}
          {kind === "seats" && <>
            <p className="muted">{seatLabel(action.event.availableSeats)}</p>
            <Input name="seats" label="Seats to add" inputMode="numeric" defaultValue={retrySeats} error={errors.seats} required />
          </>}
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" disabled={pending || blocked || (started && retrySeats === undefined)} className={kind === "delete" ? "admin-danger" : undefined}>
            {pending ? label.busy : label.submit}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
