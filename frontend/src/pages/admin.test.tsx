import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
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
let signedInUserId: string;
let list: () => Promise<Response>;
let mutate: () => Promise<Response>;

beforeEach(() => {
  role = "ADMIN";
  signedInUserId = userId;
  list = async () => Response.json([show]);
  mutate = () => { throw new Error("Unexpected event mutation"); };
  transport.mockReset();
  transport.mockImplementation(async (input, options) => {
    const path = String(input);
    if (path === "/api/health") return Response.json({ status: "ok" });
    if (path === "/api/auth/login") {
      const payload = btoa(JSON.stringify({ sub: signedInUserId, role, exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, "");
      return Response.json({ token: "eyJhbGciOiJIUzI1NiJ9." + payload + ".test", user: { id: signedInUserId, name: "Avery Patel", email, role } });
    }
    if (path === "/api/events" && !options?.method) return list();
    if (path === "/api/bookings/me") return Response.json([]);
    if (path.startsWith("/api/events") && options?.method) return mutate();
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", transport);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

function mountAdmin(path = "/login") {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

function reloadAdmin(router: ReturnType<typeof mountAdmin>) {
  const { pathname, search } = router.state.location;
  cleanup();
  return mountAdmin(pathname + search);
}

async function signIn() {
  const router = mountAdmin();
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByRole("heading", { level: 1, name: role === "ADMIN" ? "Admin dashboard" : "Discover events" });
  return router;
}

function fill(fields: Record<string, string>, form = screen.getByRole("dialog")) {
  const dialog = within(form);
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
    "Event start (local time)": "2099-01-05T20:00",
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
  const router = await signIn();
  expect(await screen.findByText("No upcoming events")).toBeVisible();
  expect(screen.getByRole("button", { name: "Create event" })).toBeEnabled();

  await act(async () => { await router.navigate("/dashboard"); });
  expect(await screen.findByRole("heading", { level: 1, name: "Discover events" })).toBeVisible();
  await act(async () => { await router.navigate("/events"); });
  expect(await screen.findByRole("heading", { level: 1, name: "Explore events" })).toBeVisible();
  await act(async () => { await router.navigate("/bookings"); });
  expect(await screen.findByRole("heading", { level: 1, name: "My bookings" })).toBeVisible();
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
  for (const label of ["Event code", "Event name", "Venue", "Category", "Event start (local time)", "Ticket price", "Available seats"]) {
    expect(dialog.getByLabelText(label)).toHaveAttribute("aria-invalid", "true");
  }
  createFields();
  fill({ "Event start (local time)": "2000-01-01T20:00", "Ticket price": "3.333", "Available seats": "-1" });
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
    dateTime: new Date("2099-01-05T20:00").toISOString(), price: "49.95", availableSeats: 10,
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

it("previews a seat preset without sending an inventory update", async () => {
  const dialog = await openAction("Add seats to Night Sessions");
  await userEvent.click(dialog.getByRole("button", { name: "+25" }));
  expect(dialog.getByLabelText("Seats to add")).toHaveValue("25");
  expect(dialog.getByLabelText("Seats after update")).toHaveTextContent("35");
});

it("filters the management table locally by event code", async () => {
  await signIn();
  await userEvent.click(await screen.findByRole("link", { name: "Manage events" }));
  expect(await screen.findByRole("row", { name: /Night Sessions/i })).toBeVisible();
  fireEvent.change(screen.getByRole("searchbox", { name: "Event name or code" }), { target: { value: "absent" } });
  expect(screen.queryByRole("row", { name: /Night Sessions/i })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox", { name: "Event name or code" }), { target: { value: "night-01" } });
  expect(screen.getByRole("row", { name: /Night Sessions/i })).toBeVisible();
});

it("opens the admin event table from portal search with its code filter applied", async () => {
  await signIn();
  fireEvent.change(await screen.findByRole("searchbox", { name: "Search events by name or code" }),
    { target: { value: "night-01" } });
  await userEvent.click(screen.getByRole("button", { name: "Submit event search" }));
  expect(await screen.findByRole("heading", { name: "Manage events", level: 1 })).toBeVisible();
  expect(screen.getByRole("searchbox", { name: "Event name or code" })).toHaveValue("night-01");
  expect(await screen.findByRole("row", { name: /Night Sessions/i })).toBeVisible();
});

it("loads fresh event inventory when entering the management route", async () => {
  await signIn();
  await screen.findByText("10 seats available");
  list = async () => Response.json([{ ...show, availableSeats: 14 }]);
  await userEvent.click(screen.getByRole("link", { name: "Manage events" }));
  expect(await screen.findByText("14 seats available")).toBeVisible();
});

it("filters the category menu and selects a suggestion with the keyboard", async () => {
  const dialog = await openAction("Create event");
  const category = dialog.getByRole("combobox", { name: "Category" });
  await userEvent.click(category);
  expect(dialog.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Music & Concerts", "Comedy", "Sports", "Technology", "Education", "Workshops",
    "Business & Networking", "Arts & Culture", "Food & Festivals", "Health & Wellness",
    "Exhibitions", "College Events", "Gaming & Esports", "Community & Social", "Other",
  ]);
  await userEvent.type(category, "netW");
  expect(dialog.getAllByRole("option").map((option) => option.textContent)).toEqual(["Business & Networking"]);
  await userEvent.keyboard("{ArrowDown}{Enter}");
  expect(category).toHaveValue("Business & Networking");
  expect(dialog.queryByRole("listbox")).not.toBeInTheDocument();
  expect(writes()).toHaveLength(0);
});

it("submits a custom category, a local minute converted to UTC, and a decimal price without the rupee sign", async () => {
  vi.stubEnv("TZ", "Asia/Kolkata");
  mutate = async () => Response.json(show, { status: 201 });
  const dialog = await openAction("Create event");
  expect(dialog.getByLabelText("Event start (local time)")).toHaveAttribute("step", "60");
  fill({
    "Event code": "local-01", "Event name": "Night Sessions", Venue: "The Warehouse",
    Category: "Independent Arts", "Event start (local time)": "2099-01-05T20:00",
    "Ticket price": "49.95", "Available seats": "10",
  });

  expect(dialog.getByLabelText("Ticket price").parentElement).toHaveTextContent("₹");
  await userEvent.click(dialog.getByRole("button", { name: "Create event" }));
  expect(JSON.parse(String(writes()[0][1]?.body))).toMatchObject({
    category: "Independent Arts", dateTime: "2099-01-05T14:30:00.000Z", price: "49.95",
  });
});

it("preserves a custom category and the original instant in a repeated local hour when editing", async () => {
  vi.stubEnv("TZ", "America/New_York");
  const event = { ...show, category: "Indie Craft Fair", dateTime: "2099-11-01T06:30:42.123Z" };
  list = async () => Response.json([event]);
  mutate = async () => Response.json(event);
  const dialog = await openAction("Edit Night Sessions");
  expect(dialog.getByRole("combobox", { name: "Category" })).toHaveValue("Indie Craft Fair");
  expect(dialog.getByLabelText("Event start (local time)")).toHaveValue("2099-11-01T01:30");

  fill({ Venue: "Main Auditorium" });
  await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(JSON.parse(String(writes()[0][1]?.body))).toMatchObject({
    category: "Indie Craft Fair", dateTime: event.dateTime, venue: "Main Auditorium",
  });
});

it("rejects a local start time that does not exist during a daylight-saving change", async () => {
  vi.stubEnv("TZ", "America/New_York");
  const dialog = await openAction("Create event");
  fill({
    "Event code": "dst-01", "Event name": "Night Sessions", Venue: "The Warehouse",
    Category: "Music", "Event start (local time)": "2099-03-08T02:30",
    "Ticket price": "49.95", "Available seats": "10",
  });
  await userEvent.click(dialog.getByRole("button", { name: "Create event" }));

  expect(dialog.getByLabelText("Event start (local time)")).toHaveAccessibleDescription(/may skip some times/i);
  expect(writes()).toHaveLength(0);
});

it("restores an inline create draft after refresh and retains it after a rejected submission", async () => {
  const router = await signIn();
  await userEvent.click(screen.getByRole("link", { name: "Create event" }));
  await screen.findByRole("heading", { name: "Create event", level: 1 });
  const fields = {
    "Event code": "draft-01", "Event name": "Draft event", Venue: "Draft Hall", Category: "Independent Arts",
    "Event start (local time)": "2099-01-05T20:00", "Ticket price": "0.10", "Available seats": "7",
  };
  fill(fields, screen.getByRole("main"));
  const restoredRouter = reloadAdmin(router);
  await screen.findByRole("heading", { name: "Create event", level: 1 });
  const form = within(screen.getByRole("main"));
  for (const [label, value] of Object.entries(fields)) expect(form.getByLabelText(label)).toHaveValue(value);
  expect(writes()).toHaveLength(0);

  mutate = async () => Response.json({ error: "Event code is already registered." }, { status: 409 });
  await userEvent.click(form.getByRole("button", { name: "Create event" }));
  expect(await form.findByRole("alert")).toHaveTextContent("Event code is already registered.");
  reloadAdmin(restoredRouter);
  await screen.findByRole("heading", { name: "Create event", level: 1 });
  expect(screen.getByLabelText("Category")).toHaveValue("Independent Arts");

  mutate = async () => Response.json(show, { status: 201 });
  await userEvent.click(screen.getByRole("button", { name: "Create event" }));
  await screen.findByText("Event created");
  expect(screen.getByLabelText("Event name")).toHaveValue("");
  expect(Object.values(sessionStorage).join(" ")).not.toContain("Independent Arts");
});

it("restores the edit dialog and blocks a draft based on an older event version", async () => {
  const router = await signIn();
  await userEvent.click(await screen.findByRole("button", { name: "Edit Night Sessions" }));
  fill({ Venue: "Unsaved venue", Category: "Custom category" });
  list = async () => Response.json([{ ...show, venue: "New server venue", updatedAt: "2026-12-02T10:00:00.000Z" }]);
  reloadAdmin(router);
  const restored = within(await screen.findByRole("dialog", { name: "Edit Night Sessions" }));

  expect(restored.getByLabelText("Venue")).toHaveValue("Unsaved venue");
  expect(restored.getByLabelText("Category")).toHaveValue("Custom category");
  expect(restored.getByRole("alert")).toHaveTextContent(/event changed since this draft/i);
  expect(restored.getByRole("button", { name: "Save changes" })).toBeDisabled();
  expect(writes()).toHaveLength(0);
  await userEvent.click(restored.getByRole("button", { name: "Cancel" }));
  await userEvent.click(await screen.findByRole("button", { name: "Edit Night Sessions" }));
  expect(within(await screen.findByRole("dialog")).getByLabelText("Venue")).toHaveValue("New server venue");
});

it("clears drafts and the stored session on logout", async () => {
  await signIn();
  await userEvent.click(screen.getByRole("link", { name: "Create event" }));
  fill({ "Event name": "Private unsaved draft" }, screen.getByRole("main"));
  expect(Object.values(sessionStorage).join(" ")).toContain("Private unsaved draft");
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await screen.findByRole("heading", { name: "Admin sign in", level: 1 });
  expect(sessionStorage.length).toBe(0);
});

it("keeps create and per-event edit drafts separate and preserves the drafted instant across timezones", async () => {
  vi.stubEnv("TZ", "Asia/Kolkata");
  const other = { ...show, id: "def7caf0-f38e-4061-b5cd-b4adf4066e11", name: "Other event", eventCode: "OTHER-01" };
  list = async () => Response.json([show, other]);
  const router = await signIn();
  await userEvent.click(screen.getByRole("link", { name: "Create event" }));
  await screen.findByRole("heading", { name: "Create event", level: 1 });
  fill({ "Event name": "Independent creation draft" }, screen.getByRole("main"));

  await act(async () => { await router.navigate("/admin"); });
  await userEvent.click(await screen.findByRole("button", { name: "Edit Night Sessions" }));
  const category = within(await screen.findByRole("dialog")).getByRole("combobox", { name: "Category" });
  await userEvent.click(category);
  await userEvent.click(screen.getByRole("option", { name: "Sports" }));
  fill({ "Event start (local time)": "2099-01-05T20:00", "Ticket price": "0.10" });
  const firstEditLocation = router.state.location.pathname + router.state.location.search;

  await act(async () => { await router.navigate("/admin/events"); });
  await userEvent.click(await screen.findByRole("button", { name: "Edit Other event" }));
  expect(within(await screen.findByRole("dialog")).getByLabelText("Ticket price")).toHaveValue(show.price);

  vi.stubEnv("TZ", "America/New_York");
  cleanup();
  const restarted = mountAdmin(firstEditLocation);
  const restored = within(await screen.findByRole("dialog", { name: "Edit Night Sessions" }));
  expect(restored.getByLabelText("Category")).toHaveValue("Sports");
  expect(restored.getByLabelText("Ticket price")).toHaveValue("0.10");
  expect(restored.getByLabelText("Event start (local time)")).toHaveValue("2099-01-05T09:30");
  expect(writes()).toHaveLength(0);
  mutate = async () => Response.json(show);
  await userEvent.click(restored.getByRole("button", { name: "Save changes" }));
  await screen.findByText("Event updated");
  const [, options] = writes()[0];
  expect(new Headers(options?.headers).get("If-Match")).toBe(JSON.stringify(show.updatedAt));
  expect(JSON.parse(String(options?.body))).toMatchObject({
    category: "Sports", dateTime: "2099-01-05T14:30:00.000Z", price: "0.10",
  });
  await act(async () => { await restarted.navigate("/admin/events/new"); });
  expect(screen.getByLabelText("Event name")).toHaveValue("Independent creation draft");
});

it("ignores a corrupted event draft and retains the authenticated session", async () => {
  const router = await signIn();
  await userEvent.click(screen.getByRole("link", { name: "Create event" }));
  fill({ "Event name": "Corrupt this draft" }, screen.getByRole("main"));
  const key = Object.keys(sessionStorage).find((entry) => sessionStorage.getItem(entry)?.includes("Corrupt this draft"));
  expect(key).toBeDefined();
  sessionStorage.setItem(key!, "{invalid");
  reloadAdmin(router);
  await screen.findByRole("heading", { name: "Create event", level: 1 });
  expect(screen.getByLabelText("Event name")).toHaveValue("");
  expect(writes()).toHaveLength(0);
});

it("clears the session and drafts when a protected request returns 401", async () => {
  await signIn();
  await userEvent.click(await screen.findByRole("button", { name: "Create event" }));
  createFields();
  expect(Object.values(sessionStorage).join(" ")).toContain("night-01");
  mutate = async () => Response.json({ error: "Invalid authentication token." }, { status: 401 });
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create event" }));
  await screen.findByText("Your session expired. Sign in again.");
  expect(sessionStorage.length).toBe(0);
});

it("keeps a leftover event draft private from a different signed-in admin", async () => {
  await signIn();
  await userEvent.click(screen.getByRole("link", { name: "Create event" }));
  fill({ "Event name": "First admin's draft" }, screen.getByRole("main"));
  const key = Object.keys(sessionStorage).find((entry) => sessionStorage.getItem(entry)?.includes("First admin's draft"));
  expect(key).toBeDefined();
  const previousDraft = sessionStorage.getItem(key!)!;
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await screen.findByRole("heading", { name: "Admin sign in", level: 1 });

  cleanup();
  signedInUserId = "4d3fa6b5-0b83-4b46-beb6-0500d063e89c";
  await signIn();
  sessionStorage.setItem(key!, previousDraft);
  await userEvent.click(screen.getByRole("link", { name: "Create event" }));
  expect(screen.getByLabelText("Event name")).toHaveValue("");
});

it("shows only minutes after changing an edit start and sends zero seconds", async () => {
  vi.stubEnv("TZ", "Asia/Kolkata");
  mutate = async () => Response.json(show);
  const dialog = await openAction("Edit Night Sessions");

  fill({ "Event start (local time)": "2099-01-05T20:01:42.123" });
  expect(dialog.getByLabelText("Event start (local time)")).toHaveValue("2099-01-05T20:01");
  await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));

  expect(JSON.parse(String(writes()[0][1]?.body)).dateTime).toBe("2099-01-05T14:31:00.000Z");
});

it("restores an unchanged edit draft at minute precision while keeping the original instant across timezones", async () => {
  vi.stubEnv("TZ", "Asia/Kolkata");
  const router = await signIn();
  await userEvent.click(await screen.findByRole("button", { name: "Edit Night Sessions" }));
  const original = within(await screen.findByRole("dialog", { name: "Edit Night Sessions" }));
  expect(original.getByLabelText("Event start (local time)")).toHaveValue("2099-01-06T01:30");
  fill({ Venue: "Unsaved Main Auditorium" });

  vi.stubEnv("TZ", "America/New_York");
  reloadAdmin(router);
  const restored = within(await screen.findByRole("dialog", { name: "Edit Night Sessions" }));
  expect(restored.getByLabelText("Event start (local time)")).toHaveValue("2099-01-05T15:00");
  expect(restored.getByLabelText("Venue")).toHaveValue("Unsaved Main Auditorium");
  expect(writes()).toHaveLength(0);

  mutate = async () => Response.json(show);
  await userEvent.click(restored.getByRole("button", { name: "Save changes" }));
  expect(JSON.parse(String(writes()[0][1]?.body)).dateTime).toBe(show.dateTime);
});
