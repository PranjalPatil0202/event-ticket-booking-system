import { afterEach, describe, expect, it, vi } from "vitest";
import { request } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("API client", () => {
  it("uses the configured API base and attaches a supplied bearer token", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ status: "ok" }));
    vi.stubGlobal("fetch", fetch);

    await expect(request("/health", { token: "example-token" })).resolves.toEqual({ status: "ok" });
    expect(fetch).toHaveBeenCalledWith("/api/health", expect.objectContaining({
      headers: expect.any(Headers),
    }));
    expect(fetch.mock.calls[0][1].headers.get("Authorization")).toBe("Bearer example-token");
  });

  it("surfaces the backend error, status and retry delay", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(
      { error: "Too many requests. Try again later." },
      { status: 429, headers: { "Retry-After": "25" } },
    )));

    await expect(request("/auth/login")).rejects.toMatchObject({
      message: "Too many requests. Try again later.", status: 429, retryAfter: "25",
    });
  });

  it("handles successful delete responses without parsing an empty body", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(request("/events/example")).resolves.toBeUndefined();
  });

  it("reports a useful message when the network is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(request("/health")).rejects.toMatchObject({ message: "Could not reach the server. Try again." });
  });
});
