import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import type { Event } from "../api/contracts";
import { useSession } from "../auth/session";

const emptyEvents: Event[] = [];

export function useEvents() {
  const { authenticatedRequest } = useSession();
  const [selection, setSelection] = useState({ query: "" });
  const [result, setResult] = useState<{ selection: typeof selection; events: Event[]; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    const path: `/${string}` = selection.query ? `/events/search?${selection.query}` : "/events";

    authenticatedRequest<Event[]>(path, { signal: controller.signal }).then(
      (events) => {
        if (!controller.signal.aborted) setResult({ selection, events });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            selection, events: [],
            error: error instanceof ApiError ? error.message : "Events could not be loaded. Try again.",
          });
        }
      },
    );
    return () => controller.abort();
  }, [selection, authenticatedRequest]);

  const loading = result?.selection !== selection;
  return {
    events: result?.events ?? emptyEvents,
    loading,
    error: loading ? undefined : result?.error,
    filtering: Boolean(selection.query),
    findEvents: (query: string) => setSelection({ query }),
    refresh: () => setSelection({ query: selection.query }),
  };
}

export function useEventClock(events: Event[]) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const update = () => setNow(Date.now());
    const nextStart = events.reduce((next, event) => {
      const start = Date.parse(event.dateTime);
      return start > now ? Math.min(start, next) : next;
    }, Infinity);
    const timer = Number.isFinite(nextStart)
      ? window.setTimeout(update, Math.min(2_147_483_647, Math.max(0, nextStart - Date.now())))
      : undefined;
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [events, now]);

  return Math.max(now, Date.now());
}
