import { request } from "./client";

export function checkHealth(signal: AbortSignal) {
  return request<{ status: "ok" }>("/health", { signal });
}
