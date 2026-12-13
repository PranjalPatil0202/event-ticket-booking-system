import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Event as TicketEvent, Role } from "../api/contracts";
import { App } from "../app";

const userId = "a11cfff3-98e0-48c7-bea2-fb04b9172c8e";
const email = "attendee@example.com";
const show: TicketEvent = {
  id: "e7051519-d36b-4d9f-b189-32d799005837",
  eventCode: "NIGHT-01",
  name: "Night Sessions",
  venue: "The Warehouse",
  category: "Music",
  dateTime: "2099-01-05T20:00:42.123Z",
  price: "49.95",
  availableSeats: 10,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};
const eventPath = `/api/events/${show.id}`;
const transport = vi.fn<typeof fetch>();
const reads = () => transport.mock.calls.filter(([path, options]) => path === "/api/events" && !options?.method);
const writes = () => transport.mock.calls.filter(([path, options]) =>
  String(path).startsWith("/api/events") && Boolean(options?.method));

let role: Role;
let list: () => Promise<Response>;
let mutate: () => Promise<Response>;

beforeEach(() => {
  role = "ADMIN";
  list = async () => Response.json([show]);
  mutate = () => { throw new Error("Unexpected event mutation"); };
  transport.mockReset();
  transport.mockImplementation(async (input, options) => {
    const path = String(input);
    if (path === "/api/health") return Response.json({ status: "ok" });
    if (path === "/api/auth/login") {
      const payload = btoa(JSON.stringify({ sub: userId, role, exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, "");
      return Response.json({ token: "eyJhbGciOiJIUzI1NiJ9." + payload + ".test", user: { id: userId, name: "Avery Patel", email, role } });
    }
    if (path === "/api/events" && !options?.method) return list();
    if (path.startsWith("/api/events") && options?.method) return mutate();
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", transport);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function signIn() {
  render(<MemoryRouter initialEntries={["/login"]}><App /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByRole("heading", { level: 1, name: role === "ADMIN" ? "Admin dashboard" : "Discover events" });
}

function fill(fields: Record<string, string>) {
  const dialog = within(screen.getByRole("dialog"));
  for (const [label, value] of Object.entries(fields)) {
    fireEvent.change(dialog.getByLabelText(label, { exact: true }), { target: { value } });
  }
}

function createFields() {
  fill({
    "Event code": " night-01 ",
    "Event name": " Night Sessions ",
    Venue: " The Warehouse ",
    Category: " Music ",
    "Event start (UTC)": "2099-01-05T20:00",
    "Ticket price": "49.95",
    "Available seats": "10",
  });
}

async function openAction(name: string) {
  await signIn();
  await userEvent.click(await screen.findByRole("button", { name }));
  return within(screen.getByRole("dialog"));
}

it("loads real upcoming admin events and presents their details", async () => {
  let complete!: (response: Response) => void;
  list = () => new Promise((resolve) => { complete = resolve; });
  await signIn();
  expect(await screen.findByText("Loading events…")).toBeVisible();
  expect(new Headers(reads()[0][1]?.headers).get("Authorization")).toMatch(/^Bearer /);
  complete(Response.json([show]));
  const card = within(await screen.findByRole("article", { name: "Night Sessions" }));
  expect(card.getByText("NIGHT-01")).toBeVisible();
  expect(card.getByText("The Warehouse")).toBeVisible();
  expect(card.getByText("10 seats available")).toBeVisible();
  expect(card.getByText("49.95")).toBeVisible();
});

it("provides an empty state and keeps Discover and My bookings accessible to ADMIN", async () => {
  list = async () => Response.json([]);
  await signIn();
  expect(await screen.findByText("No upcoming events")).toBeVisible();
  expect(screen.getByRole("button", { name: "Create event" })).toBeEnabled();
  expect(screen.getByRole("link", { name: "Discover" })).toHaveAttribute("href", "/dashboard");
  expect(screen.getByRole("link", { name: "My bookings" })).toHaveAttribute("href", "/bookings");
});

it("denies a USER access to the admin controls", async () => {
  role = "USER";
  await signIn();
  const before = reads().length;
  await userEvent.click(screen.getByRole("link", { name: "Admin dashboard" }));
  expect(await screen.findByRole("heading", { name: "Access denied" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Create event" })).not.toBeInTheDocument();
  expect(reads()).toHaveLength(before);
});

it("retries a failed event listing", async () => {
  list = async () => Response.json({ error: "Internal server error." }, { status: 500 });
  await signIn();
  expect(await screen.findByRole("alert")).toHaveTextContent("Internal server error.");
  list = async () => Response.json([show]);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: "Night Sessions" })).toBeVisible();
});

it("validates all seven required event fields and rejects past dates, invalid prices and invalid seats", async () => {
  const dialog = await openAction("Create event");
  await userEvent.click(dialog.getByRole("button", { name: "Create event" }));
  expect(dialog.getByLabelText("Event code")).toHaveFocus();
  for (const label of ["Event code", "Event name", "Venue", "Category", "Event start (UTC)", "Ticket price", "Available seats"]) {
    expect(dialog.getByLabelText(label)).toHaveAttribute("aria-invalid", "true");
  }
  createFields();
  fill({ "Event start (UTC)": "2000-01-01T20:00", "Ticket price": "3.333", "Available seats": "-1" });
  await userEvent.click(dialog.getByRole("button", { name: "Create event" }));
  expect(dialog.getByText("Choose a future start time.")).toBeVisible();
  expect(dialog.getByText("Enter a nonnegative price with up to 10 whole digits and 2 decimal places.")).toBeVisible();
  expect(dialog.getByText("Enter a whole number of seats from 0 to 2,147,483,647.")).toBeVisible();
  expect(writes()).toHaveLength(0);
});

it("creates a normalized event once and refreshes the listing", async () => {
  let complete!: (response: Response) => void;
  list = async () => Response.json([]);
  mutate = () => new Promise((resolve) => { complete = resolve; });
  const dialog = await openAction("Create event");
  createFields();
  await userEvent.click(dialog.getByRole("button", { name: "Create event" }));
  const pending = dialog.getByRole("button", { name: "Creating…" });
  expect(pending).toBeDisabled();
  fireEvent.submit(pending.closest("form")!);
  expect(writes()).toHaveLength(1);
  const [path, options] = writes()[0];
  expect(path).toBe("/api/events");
  expect(options?.method).toBe("POST");
  expect(JSON.parse(String(options?.body))).toEqual({
    eventCode: "NIGHT-01", name: "Night Sessions", venue: "The Warehouse", category: "Music",
    dateTime: "2099-01-05T20:00:00.000Z", price: "49.95", availableSeats: 10,
  });
  list = async () => Response.json([show]);
  complete(Response.json(show, { status: 201 }));
  expect(await screen.findByText("Event created")).toBeVisible();
  expect(await screen.findByRole("heading", { name: "Night Sessions" })).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("shows a duplicate event-code conflict without losing the draft", async () => {
  mutate = async () => Response.json({ error: "Event code is already registered." }, { status: 409 });
  const dialog = await openAction("Edit Night Sessions");
  fill({ "Event code": "other-code" });
  await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Event code is already registered.");
  expect(dialog.getByLabelText("Event code")).toHaveValue("other-code");
});

it("sends all seven PUT fields and preserves the unchanged start time to the millisecond", async () => {
  mutate = async () => {
    const updated = { ...show, venue: "Main Auditorium" };
    list = async () => Response.json([updated]);
    return Response.json(updated);
  };
  const dialog = await openAction("Edit Night Sessions");
  fill({ Venue: "Main Auditorium" });
  await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Event updated")).toBeVisible();
  expect(await screen.findByText("Main Auditorium")).toBeVisible();
  const [path, options] = writes()[0];
  expect(path).toBe(eventPath);
  expect(options?.method).toBe("PUT");
  expect(JSON.parse(String(options?.body))).toEqual({
    eventCode: show.eventCode, name: show.name, venue: "Main Auditorium", category: show.category,
    dateTime: show.dateTime, price: show.price, availableSeats: show.availableSeats,
  });
});

it("explains protected field conflicts without hiding descriptive edits", async () => {
  mutate = async () => Response.json({ error: "Only descriptive fields can change after bookings exist." }, { status: 409 });
  const dialog = await openAction("Edit Night Sessions");
  fill({ "Ticket price": "20.00" });
  await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Only descriptive fields can change after bookings exist.");
  expect(dialog.getByText("Keep the event code, start time, ticket price and available seats at their current values.")).toBeVisible();
  expect(dialog.getByLabelText("Venue")).toBeEnabled();
});

it("asks for deletion confirmation and accepts the empty 204 response", async () => {
  mutate = async () => {
    list = async () => Response.json([]);
    return new Response(null, { status: 204 });
  };
  const dialog = await openAction("Delete Night Sessions");
  expect(writes()).toHaveLength(0);
  await userEvent.click(dialog.getByRole("button", { name: "Delete event" }));
  expect(await screen.findByText("Event deleted")).toBeVisible();
  expect(await screen.findByText("No upcoming events")).toBeVisible();
  const [path, options] = writes()[0];
  expect(path).toBe(eventPath);
  expect(options?.method).toBe("DELETE");
  expect(options?.body).toBeUndefined();
});

it("reports that events with booking history cannot be deleted", async () => {
  mutate = async () => Response.json({ error: "Events with booking history cannot be deleted." }, { status: 409 });
  const dialog = await openAction("Delete Night Sessions");
  await userEvent.click(dialog.getByRole("button", { name: "Delete event" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Events with booking history cannot be deleted.");
  expect(screen.getByRole("heading", { name: "Night Sessions" })).toBeVisible();
});

it("validates seats, posts only the increment, and refreshes the count", async () => {
  mutate = async () => {
    const updated = { ...show, availableSeats: 13 };
    list = async () => Response.json([updated]);
    return Response.json(updated);
  };
  const dialog = await openAction("Add seats to Night Sessions");
  for (const quantity of ["0", "1.5", "2147483648"]) {
    fill({ "Seats to add": quantity });
    await userEvent.click(dialog.getByRole("button", { name: "Add seats" }));
    expect(dialog.getByText("Enter a whole number of seats from 1 to 2,147,483,647.")).toBeVisible();
  }
  expect(writes()).toHaveLength(0);
  fill({ "Seats to add": "3" });
  await userEvent.click(dialog.getByRole("button", { name: "Add seats" }));
  expect(await screen.findByText("Seats added")).toBeVisible();
  expect(await screen.findByText("13 seats available")).toBeVisible();
  const [path, options] = writes()[0];
  expect(path).toBe(eventPath + "/add-seats");
  expect(options?.method).toBe("POST");
  expect(JSON.parse(String(options?.body))).toEqual({ seats: 3 });
});

it("shows the inventory limit from the server", async () => {
  mutate = async () => Response.json({ error: "Adding seats would exceed the inventory limit." }, { status: 409 });
  const dialog = await openAction("Add seats to Night Sessions");
  fill({ "Seats to add": "1" });
  await userEvent.click(dialog.getByRole("button", { name: "Add seats" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Adding seats would exceed the inventory limit.");
});

it("stops adding seats when an event reaches its start with the dialog open", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const start = Date.now() + 120_000;
  list = async () => Response.json([{ ...show, dateTime: new Date(start).toISOString() }]);
  const dialog = await openAction("Add seats to Night Sessions");
  fill({ "Seats to add": "1" });
  vi.setSystemTime(start);
  act(() => window.dispatchEvent(new Event("focus")));
  await waitFor(() => expect(dialog.getByRole("button", { name: "Add seats" })).toBeDisabled());
  expect(dialog.getByText("Event has already started.")).toBeVisible();
  expect(writes()).toHaveLength(0);
});

it("uses the loaded version and refreshes after a stale edit", async () => {
  mutate = async () => {
    list = async () => Response.json([{ ...show, availableSeats: 12 }]);
    return Response.json({ error: "This event changed since you opened it." }, { status: 412 });
  };
  const dialog = await openAction("Edit Night Sessions");
  fill({ Venue: "New hall" });
  await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("This event changed since you opened it.");
  expect(new Headers(writes()[0][1]?.headers).get("If-Match")).toBe(JSON.stringify(show.updatedAt));
  expect(await screen.findByText("12 seats available")).toBeVisible();
  expect(dialog.getByRole("button", { name: "Save changes" })).toBeDisabled();
});

it("keeps the seat increase key and payload on a manual retry after a lost response", async () => {
  mutate = async () => { throw new TypeError("Failed to fetch"); };
  const dialog = await openAction("Add seats to Night Sessions");
  fill({ "Seats to add": "3" });
  await userEvent.click(dialog.getByRole("button", { name: "Add seats" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent(/outcome is unknown/i);
  expect(writes()).toHaveLength(1);
  await userEvent.click(dialog.getByRole("button", { name: "Add seats" }));
  const keys = writes().map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"));
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0], keys[0]]);
  expect(writes().map(([, init]) => JSON.parse(String(init?.body)))).toEqual([{ seats: 3 }, { seats: 3 }]);
});
