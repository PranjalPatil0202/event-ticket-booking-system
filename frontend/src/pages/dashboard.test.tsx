import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../app";
import type { Event, Role } from "../api/contracts";

const id = "a11cfff3-98e0-48c7-bea2-fb04b9172c8e";
const email = "attendee@example.com";
const show: Event = {
  id: "e7051519-d36b-4d9f-b189-32d799005837",
  eventCode: "NIGHT-01",
  name: "Night Sessions",
  venue: "The Warehouse",
  category: "Music",
  dateTime: "2099-01-05T20:00:00.000Z",
  price: "0.10",
  availableSeats: 10,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};
const transport = vi.fn<typeof fetch>();
const calls = (prefix: string) => transport.mock.calls.filter(([url]) => String(url).startsWith(prefix));
const respond = (data: unknown) => Promise.resolve(Response.json(data));

let role: Role;
let list: () => Promise<Response>;
let search: () => Promise<Response>;
let book: () => Promise<Response>;

beforeEach(() => {
  role = "USER";
  list = () => respond([show]);
  search = () => respond([]);
  book = () => { throw new Error("Unexpected booking"); };
  transport.mockReset();
  transport.mockImplementation(async (input) => {
    const path = String(input);
    if (path === "/api/health") return Response.json({ status: "ok" });
    if (path === "/api/auth/login") {
      const token = "eyJhbGciOiJIUzI1NiJ9." + btoa(JSON.stringify({
        role, sub: id, exp: Math.floor(Date.now() / 1000) + 3600,
      })).replace(/=+$/, "") + ".test-signature";
      return Response.json({ token, user: { id, role, email, name: "Avery Patel" } });
    }
    if (path === "/api/events") return list();
    if (path.startsWith("/api/events/search?")) return search();
    if (path === `/api/events/${show.id}/book`) return book();
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", transport);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function signIn() {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/login"] });
  render(<RouterProvider router={router} />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  return router;
}

async function viewBooking() {
  await signIn();
  await userEvent.click(await screen.findByRole("button", { name: "Book tickets for Night Sessions" }));
  return screen.getByRole("dialog", { name: "Book Night Sessions" });
}

function applyFilters() {
  return userEvent.click(screen.getByRole("button", { name: "Apply filters" }));
}

it("welcomes the current user and loads upcoming event details with a bearer token", async () => {
  let complete!: (response: Response) => void;
  list = () => new Promise((resolve) => { complete = resolve; });
  await signIn();
  expect(await screen.findByText("Welcome, Avery Patel")).toBeVisible();
  expect(screen.getByText("Loading events…")).toBeVisible();
  const request = calls("/api/events")[0][1];
  expect(new Headers(request?.headers).get("Authorization")).toMatch(/^Bearer /);
  complete(Response.json([show]));
  expect(await screen.findByRole("heading", { name: "Night Sessions" })).toBeVisible();
  expect(screen.getByText("The Warehouse")).toBeVisible();
  expect(screen.getByText("10 seats available")).toBeVisible();
  expect(screen.getByText("0.10")).toBeVisible();
});

it("sends combined text, UTC date bounds and decimal prices, then resets to the event listing", async () => {
  await signIn();
  await screen.findByRole("heading", { name: "Night Sessions" });

  for (const [label, value] of [
    ["Event name", " Night & live "], ["Venue", " Warehouse "], ["Category", "Music"],
    ["From date", "2099-01-05"], ["To date", "2099-01-06"], ["Minimum price", "0.10"], ["Maximum price", "25.00"],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  await applyFilters();
  expect(await screen.findByText("No matching events")).toBeVisible();
  const [url] = calls("/api/events/search?")[0];
  expect(Object.fromEntries(new URL(String(url), "https://example.invalid").searchParams)).toEqual({
    name: "Night & live", venue: "Warehouse", category: "Music",
    dateFrom: "2099-01-05T00:00:00.000Z", dateTo: "2099-01-06T23:59:59.999Z",
    minPrice: "0.10", maxPrice: "25.00",
  });
  await userEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(await screen.findByRole("heading", { name: "Night Sessions" })).toBeVisible();
  expect(screen.getByLabelText("Event name")).toHaveValue("");
  expect(calls("/api/events/search?")).toHaveLength(1);
});

it("rejects invalid price and date ranges before contacting the search API", async () => {
  await signIn();
  await screen.findByRole("heading", { name: "Night Sessions" });
  fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2099-01-06" } });
  fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2099-01-05" } });
  await applyFilters();
  expect(await screen.findByRole("alert")).toHaveTextContent("The end date must be on or after the start date.");
  fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2099-01-07" } });
  fireEvent.change(screen.getByLabelText("Minimum price"), { target: { value: "0.001" } });
  await applyFilters();
  expect(screen.getByRole("alert")).toHaveTextContent("Use nonnegative prices with up to two decimal places.");
  expect(calls("/api/events/search?")).toHaveLength(0);
});

it("handles an event API failure and lets the user retry", async () => {
  list = () => Promise.resolve(Response.json({ error: "Internal server error." }, { status: 500 }));
  await signIn();
  expect(await screen.findByRole("alert")).toHaveTextContent("Internal server error.");
  list = () => respond([show]);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: "Night Sessions" })).toBeVisible();
});

it("disables sold-out and already-started events", async () => {
  list = () => respond([
    { ...show, availableSeats: 0 },
    { ...show, id: id, name: "Early show", dateTime: "2000-01-01T15:00:00.000Z" },
  ]);
  await signIn();
  expect(await screen.findByRole("button", { name: "Book tickets for Night Sessions" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Book tickets for Early show" })).toBeDisabled();
});

it("gives ADMIN accounts the same user booking access", async () => {
  role = "ADMIN";
  const router = await signIn();
  expect(await screen.findByRole("heading", { name: "Admin dashboard" })).toBeVisible();
  await act(async () => { await router.navigate("/dashboard"); });
  expect(await screen.findByRole("button", { name: "Book tickets for Night Sessions" })).toBeEnabled();
});

it("validates whole-number ticket quantities and available seats", async () => {
  const dialog = within(await viewBooking());
  const quantity = dialog.getByLabelText("Ticket quantity");
  for (const value of ["0", "1.5", "2147483648"]) {
    fireEvent.change(quantity, { target: { value } });
    await userEvent.click(dialog.getByRole("button", { name: "Confirm booking" }));
    expect(dialog.getByRole("alert")).toHaveTextContent("Enter a positive whole number of tickets.");
  }
  fireEvent.change(quantity, { target: { value: "11" } });
  await userEvent.click(dialog.getByRole("button", { name: "Confirm booking" }));
  expect(dialog.getByRole("alert")).toHaveTextContent("Only 10 seats are available.");
  expect(calls(`/api/events/${show.id}/book`)).toHaveLength(0);
});

it("calculates the exact total, prevents duplicate booking and refreshes from the confirmed result", async () => {
  let complete!: (response: Response) => void;
  book = () => new Promise((resolve) => { complete = resolve; });
  const dialog = within(await viewBooking());
  fireEvent.change(dialog.getByLabelText("Ticket quantity"), { target: { value: "3" } });
  expect(dialog.getByLabelText("Estimated total")).toHaveTextContent("0.30");
  await userEvent.click(dialog.getByRole("button", { name: "Confirm booking" }));
  const button = dialog.getByRole("button", { name: "Booking…" });
  expect(button).toBeDisabled();
  fireEvent.submit(button.closest("form")!);
  const sent = calls(`/api/events/${show.id}/book`);
  expect(sent).toHaveLength(1);
  expect(sent[0][1]?.method).toBe("POST");
  expect(JSON.parse(String(sent[0][1]?.body))).toEqual({ tickets: 3 });
  list = () => respond([{ ...show, availableSeats: 7 }]);
  complete(Response.json({ ticketQuantity: 3, totalPrice: "0.45" }, { status: 201 }));
  expect(await screen.findByText(/3 tickets confirmed.*0\.45/)).toBeVisible();
  expect(await screen.findByText("7 seats available")).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("shows a concurrent inventory conflict and refreshes the available seats", async () => {
  book = async () => {
    list = () => respond([{ ...show, availableSeats: 0 }]);
    return Response.json({ error: "Not enough seats available." }, { status: 409 });
  };
  const dialog = within(await viewBooking());
  await userEvent.click(dialog.getByRole("button", { name: "Confirm booking" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Not enough seats available.");
  await waitFor(() => expect(dialog.getByRole("button", { name: "Confirm booking" })).toBeDisabled());
  expect(dialog.getByText("Sold out")).toBeVisible();
});

it("clears the protected session if Express rejects a booking token", async () => {
  book = async () => Response.json({ error: "Invalid authentication token." }, { status: 401 });
  const dialog = within(await viewBooking());
  await userEvent.click(dialog.getByRole("button", { name: "Confirm booking" }));
  expect(await screen.findByText("Your session expired. Sign in again.")).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("reuses one idempotency key when manually retrying an ambiguous booking response", async () => {
  book = async () => { throw new TypeError("Failed to fetch"); };
  const dialog = within(await viewBooking());
  await userEvent.click(dialog.getByRole("button", { name: "Confirm booking" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent(/outcome is unknown/i);
  expect(calls(`/api/events/${show.id}/book`)).toHaveLength(1);
  await userEvent.click(dialog.getByRole("button", { name: "Confirm booking" }));
  const requests = calls(`/api/events/${show.id}/book`);
  const keys = requests.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"));
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0], keys[0]]);
});

it("opens event details from the current catalogue, then books through the existing flow", async () => {
  await signIn();
  await userEvent.click(await screen.findByRole("link", { name: "View details for Night Sessions" }));
  expect(await screen.findByRole("heading", { level: 1, name: "Night Sessions" })).toBeVisible();
  expect(screen.getByText("NIGHT-01")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Book tickets for Night Sessions" }));
  const dialog = within(screen.getByRole("dialog", { name: "Book Night Sessions" }));
  await userEvent.click(dialog.getByRole("button", { name: "Add a ticket" }));
  expect(dialog.getByLabelText("Ticket quantity")).toHaveValue("2");
  expect(dialog.getByLabelText("Estimated total")).toHaveTextContent("0.20");
});

it("opens a booking receipt with the persisted total and a way to view My bookings", async () => {
  book = async () => Response.json({
    id, ticketQuantity: 1, totalPrice: "0.15", bookedAt: "2026-12-01T10:00:00.000Z", status: "CONFIRMED",
  }, { status: 201 });
  const dialog = within(await viewBooking());
  await userEvent.click(dialog.getByRole("button", { name: "Confirm booking" }));
  await userEvent.click(await screen.findByRole("button", { name: "View booking confirmation" }));
  const receipt = within(screen.getByRole("dialog", { name: "Booking confirmed" }));
  expect(receipt.getByText("0.15")).toBeVisible();
  expect(receipt.getByRole("link", { name: "View my bookings" })).toHaveAttribute("href", "/bookings");
});

it("applies a category shortcut using the existing search API", async () => {
  await signIn();
  await userEvent.click(await screen.findByRole("button", { name: "Browse Music events" }));
  const [url] = calls("/api/events/search?")[0];
  expect(new URL(String(url), "https://example.invalid").searchParams.get("category")).toBe("Music");
  expect(screen.getByLabelText("Category")).toHaveValue("Music");
});

it("uses the portal search to open Explore with a real name filter", async () => {
  await signIn();
  await screen.findByRole("heading", { name: "Discover events", level: 1 });
  const search = screen.getByRole("searchbox", { name: "Search events" });
  await userEvent.type(search, " Night Sessions ");
  await userEvent.click(screen.getByRole("button", { name: "Submit event search" }));
  expect(await screen.findByRole("heading", { name: "Explore events", level: 1 })).toBeVisible();
  expect(screen.getByLabelText("Event name")).toHaveValue("Night Sessions");
  await waitFor(() => expect(calls("/api/events/search?")).toHaveLength(1));
  const [url] = calls("/api/events/search?")[0];
  expect(new URL(String(url), "https://example.invalid").searchParams.get("name")).toBe("Night Sessions");
  await userEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  await waitFor(() => expect(screen.getByLabelText("Event name")).toHaveValue(""));
});
