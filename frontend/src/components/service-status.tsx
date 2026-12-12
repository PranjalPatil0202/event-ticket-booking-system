import { useEffect, useState } from "react";
import { checkHealth } from "../api/health";
import { ErrorMessage, Loading } from "./ui";

export function ServiceStatus() {
  const [status, setStatus] = useState<"checking" | "online" | "offline">("checking");

  useEffect(() => {
    const controller = new AbortController();
    checkHealth(controller.signal).then(
      (health) => {
        if (!controller.signal.aborted) setStatus(health.status === "ok" ? "online" : "offline");
      },
      () => {
        if (!controller.signal.aborted) setStatus("offline");
      },
    );
    return () => controller.abort();
  }, []);

  if (status === "checking") return <Loading label="Checking service" />;
  if (status === "offline") return <ErrorMessage>Booking service unavailable</ErrorMessage>;
  return <span className="feedback" role="status"><span className="status-dot" />Booking service online</span>;
}
