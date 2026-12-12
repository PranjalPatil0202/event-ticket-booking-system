export class ApiError extends Error {
  constructor(message: string, readonly status?: number, readonly retryAfter?: string) {
    super(message);
    this.name = "ApiError";
  }
}

export type RequestOptions = Omit<RequestInit, "body"> & { json?: unknown; token?: string };

const baseUrl = (import.meta.env.VITE_API_URL?.trim() || "/api").replace(/\/+$/, "");

export async function request<T>(path: `/${string}`, options: RequestOptions = {}): Promise<T> {
  const { token, json, headers: initialHeaders, ...init } = options;
  const headers = new Headers(initialHeaders);
  headers.set("Accept", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (json !== undefined) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(baseUrl + path, { ...init, headers, body: JSON.stringify(json) });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError("Could not reach the server. Try again.");
  }

  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const message = typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
      ? data.error
      : "The request could not be completed.";
    throw new ApiError(message, response.status, response.headers.get("Retry-After") ?? undefined);
  }
  if (data === undefined) throw new ApiError("The server returned an unexpected response.", response.status);
  return data as T;
}
