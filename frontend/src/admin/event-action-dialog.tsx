import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, type RequestOptions } from "../api/client";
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
  const { authenticatedRequest } = useSession();
  const attempt = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<EventFieldErrors>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const { kind } = action;
  const event = kind === "create" ? undefined : action.event;
  const label = labels[kind];

  useEffect(() => () => attempt.current?.abort(), []);

  useEffect(() => {
    if (Object.keys(errors).length) formRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
  }, [errors]);

  async function submit(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    if (attempt.current || started) return;
    if (event && Date.parse(event.dateTime) <= Date.now()) {
      setError("Event has already started.");
      return;
    }

    const form = new FormData(submission.currentTarget);
    const eventPath: `/${string}` = event ? `/events/${encodeURIComponent(event.id)}` : "/events";
    const options: Omit<RequestOptions, "token"> = { method: "POST" };
    let path = eventPath;
    setError("");
    setErrors({});

    if (kind === "delete") {
      options.method = "DELETE";
    } else if (kind === "seats") {
      const seats = parseSeats(String(form.get("seats") ?? "").trim(), 1);
      if (seats === null) {
        setErrors({ seats: "Enter a whole number of seats from 1 to 2,147,483,647." });
        return;
      }
      path = `${eventPath}/add-seats`;
      options.json = { seats };
    } else {
      const { data, errors } = parseEventForm(form);
      if (!data) {
        setErrors(errors);
        return;
      }
      options.method = kind === "edit" ? "PUT" : "POST";
      options.json = data;
    }

    const controller = new AbortController();
    attempt.current = controller;
    setPending(true);
    try {
      const result = await authenticatedRequest<Event | undefined>(path, { ...options, signal: controller.signal });
      if (!controller.signal.aborted) onSuccess(label.success, result?.name ?? event?.name ?? "Event");
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof ApiError ? error.message : "The event could not be updated. Try again.");
        if (error instanceof ApiError && (error.status === 404 || error.status === 409)) onRefresh();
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
        {error === protectedFields && <p className="muted">Keep the event code, start time, ticket price and available seats at their current values.</p>}
        {started && error !== "Event has already started." && <p className="muted">Event has already started.</p>}
        <fieldset disabled={pending || started} className="grid gap-3">
          {(kind === "create" || kind === "edit") && <EventFields event={event} errors={errors} />}
          {kind === "delete" && <p className="muted">Deleting this event removes it from upcoming listings. Events with booking history cannot be deleted.</p>}
          {kind === "seats" && <>
            <p className="muted">{seatLabel(action.event.availableSeats)}</p>
            <Input name="seats" label="Seats to add" inputMode="numeric" error={errors.seats} required />
          </>}
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" disabled={pending || started} className={kind === "delete" ? "admin-danger" : undefined}>
            {pending ? label.busy : label.submit}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
