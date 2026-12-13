export class ApiError extends Error {
  constructor(message: string, readonly status?: number, readonly retryAfter?: string,
    readonly timedOut = false, readonly outcomeUnknown = false) {
    super(message);
    this.name = "ApiError";
  }
}

export type RequestOptions = Omit<RequestInit, "body"> & { json?: unknown; token?: string };

const baseUrl = (import.meta.env.VITE_API_URL?.trim() || "/api").replace(/\/+$/, "");
const requestTimeoutMs = 10_000;

export async function request<T>(path: `/${string}`, options: RequestOptions = {}): Promise<T> {
  const { token, json, headers: initialHeaders, signal, ...init } = options;
  const headers = new Headers(initialHeaders);
  headers.set("Accept", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (json !== undefined) headers.set("Content-Type", "application/json");

  const writes = !["GET", "HEAD", "OPTIONS"].includes(init.method?.toUpperCase() ?? "GET");
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), requestTimeoutMs);
  const requestSignal = signal ? AbortSignal.any([deadline.signal, signal]) : deadline.signal;
  try {
    const response = await fetch(baseUrl + path, { ...init, signal: requestSignal, headers, body: JSON.stringify(json) });
    if (response.status === 204) return undefined as T;
    const data: unknown = await response.json().catch(() => undefined);
    if (requestSignal.aborted) throw requestSignal.reason;
    if (!response.ok) {
      const message = typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
        ? data.error
        : "The request could not be completed.";
      throw new ApiError(message, response.status, response.headers.get("Retry-After") ?? undefined, false, writes && response.status >= 500);
    }
    if (data === undefined) throw new ApiError("The server returned an unexpected response.", response.status, undefined, false, writes);
    return data as T;
  } catch (error) {
    if (signal?.aborted || error instanceof ApiError) throw error;
    if (deadline.signal.aborted) throw new ApiError("The request timed out.", undefined, undefined, true, writes);
    throw new ApiError("Could not reach the server. Try again.", undefined, undefined, false, writes);
  } finally {
    clearTimeout(timer);
  }
}
