import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { request } from "./api/client";
import { ServiceStatus } from "./components/service-status";
import { formatDateTime } from "./events/event-format";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("bounds stalled requests and marks mutation timeouts as unknown outcomes", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn((_url: string, options: RequestInit) => new Promise<Response>((_, reject) => {
    options.signal?.addEventListener("abort", () => reject(options.signal?.reason), { once: true });
    setTimeout(() => reject(new Error("transport eventually failed")), 30_000);
  }));
  vi.stubGlobal("fetch", fetch);
  const operation = request("/events/example/book", { method: "POST", json: { tickets: 2 } });
  const rejection = expect(operation).rejects.toMatchObject({ timedOut: true, outcomeUnknown: true });
  await vi.advanceTimersByTimeAsync(30_000);
  await rejection;
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("calls the health check API reachability", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "ok" })));
  render(<ServiceStatus />);
  expect(await screen.findByText("API reachable")).toBeVisible();
});

it("formats the same instant in the current browser timezone on each read", () => {
  const Formatter = Intl.DateTimeFormat;
  let timeZone = "Asia/Kolkata";
  const factory = function(locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    return new Formatter(locales, { timeZone, ...options });
  };
  vi.stubGlobal("Intl", { ...Intl, DateTimeFormat: factory });
  const instant = "2099-01-05T21:30:00Z";
  const options = { dateStyle: "medium", timeStyle: "short" } as const;
  expect(formatDateTime(instant)).toBe(new Formatter(undefined, { ...options, timeZone }).format(new Date(instant)));
  timeZone = "America/Los_Angeles";
  expect(formatDateTime(instant)).toBe(new Formatter(undefined, { ...options, timeZone }).format(new Date(instant)));
});

it("uses focus colors with sufficient contrast on light and dark surfaces", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const color = (key: string) => new RegExp("--" + key + ":\\s*#([a-f0-9]{6})", "i").exec(css)?.[1];
  const luminance = (hex: string) => hex.match(/../g)!.map((v) => parseInt(v, 16) / 255)
    .map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const contrast = (a: string, b: string) => {
    const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (values[0] + .05) / (values[1] + .05);
  };
  expect(color("color-focus-light")).toBeDefined();
  expect(color("color-focus-dark")).toBeDefined();
  expect(contrast(color("color-focus-light")!, "ffffff")).toBeGreaterThanOrEqual(3);
  expect(contrast(color("color-focus-light")!, "f8f7fb")).toBeGreaterThanOrEqual(3);
  expect(contrast(color("color-focus-dark")!, "191629")).toBeGreaterThanOrEqual(3);
});
