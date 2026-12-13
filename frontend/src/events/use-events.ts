import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import type { Event } from "../api/contracts";
import { useSession } from "../auth/session";

const emptyEvents: Event[] = [];

export function useEvents(initialQuery = "") {
  const { authenticatedRequest } = useSession();
  const [selection, setSelection] = useState({ query: initialQuery });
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
