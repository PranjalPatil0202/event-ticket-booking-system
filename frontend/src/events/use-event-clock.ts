import { useEffect, useState } from "react";

export function useEventClock(events: readonly { dateTime: string }[]) {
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
