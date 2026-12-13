import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PersonalBooking, Role } from "../api/contracts";
import { App } from "../app";

const userId = "a11cfff3-98e0-48c7-bea2-fb04b9172c8e";
const email = "attendee@example.com";
const booking: PersonalBooking = {
  id: "58054965-67c7-4b32-9a8d-2f46ab257aaa",
  bookedAt: "2026-12-01T10:00:00.000Z",
  ticketQuantity: 2,
  totalPrice: "19.85",
  status: "CONFIRMED",
  event: {
    id: "e7051519-d36b-4d9f-b189-32d799005837",
    eventCode: "NIGHT-01",
    name: "Night Sessions",
    venue: "The Warehouse",
    category: "Music",
    dateTime: "2099-01-05T20:00:00.000Z",
    price: "999.00",
  },
};
const cancelled = { ...booking, status: "CANCELLED" as const };
const otherHistory = (name: string, status: PersonalBooking["status"], dateTime: string, id: string): PersonalBooking => ({
  ...booking, id, status, event: { ...booking.event, name, dateTime },
});
const transport = vi.fn<typeof fetch>();
const historyCalls = () => transport.mock.calls.filter(([url]) => url === "/api/bookings/me");
const cancellationCalls = () => transport.mock.calls.filter(([url]) => url === `/api/bookings/${booking.id}/cancel`);

let role: Role;
let history: () => Promise<Response>;
let cancellation: () => Promise<Response>;
let seats: number;

beforeEach(() => {
  role = "USER";
  seats = 3;
  history = async () => Response.json([booking]);
  cancellation = () => { throw new Error("Unexpected cancellation"); };
  transport.mockReset();
  transport.mockImplementation(async (input) => {
    const path = String(input);
    if (path === "/api/health") return Response.json({ status: "ok" });
    if (path === "/api/auth/login") {
      const payload = btoa(JSON.stringify({ sub: userId, role, exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, "");
      return Response.json({ token: "eyJhbGciOiJIUzI1NiJ9." + payload + ".test", user: { id: userId, name: "Avery Patel", email, role } });
    }
    if (path === "/api/events") return Response.json([{ ...booking.event, availableSeats: seats }]);
    if (path === "/api/bookings/me") return history();
    if (path === `/api/bookings/${booking.id}/cancel`) return cancellation();
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", transport);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function openBookings() {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/login"] });
  render(<RouterProvider router={router} />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByRole("heading", { level: 1, name: role === "ADMIN" ? "Admin dashboard" : "Discover events" });
  if (role === "ADMIN") {
    await act(async () => { await router.navigate("/bookings"); });
  } else {
    await userEvent.click(screen.getByRole("link", { name: "My bookings" }));
  }
}

async function openConfirmation() {
  await openBookings();
  await userEvent.click(await screen.findByRole("button", { name: "Cancel booking for Night Sessions" }));
  return within(screen.getByRole("dialog", { name: "Cancel booking for Night Sessions?" }));
}

it("loads owner history with the bearer token and shows the original stored price and booking details", async () => {
  let complete!: (response: Response) => void;
  history = () => new Promise((resolve) => { complete = resolve; });
  await openBookings();
  expect(await screen.findByText("Loading bookings…")).toBeVisible();
  expect(new Headers(historyCalls()[0][1]?.headers).get("Authorization")).toMatch(/^Bearer /);
  complete(Response.json([
    booking,
    otherHistory("Past matinee", "CANCELLED", "2000-01-02T18:00:00.000Z", userId),
  ]));
  const card = within(await screen.findByRole("article", { name: "Night Sessions" }));
  expect(card.getByText("The Warehouse")).toBeVisible();
  expect(card.getByText("Music")).toBeVisible();
  expect(card.getByText("2 tickets")).toBeVisible();
  expect(card.getByText("19.85")).toBeVisible();
  expect(card.getByText("Confirmed")).toBeVisible();
  expect(card.getByText("Event date")).toBeVisible();
  expect(card.getByText("Booked on")).toBeVisible();
  const dateTimes = card.getAllByRole("time").map((element) => element.getAttribute("datetime"));
  expect(dateTimes).toEqual([booking.event.dateTime, booking.bookedAt]);
  expect(within(screen.getByRole("article", { name: "Past matinee" })).getByText("Cancelled")).toBeVisible();
});

it("shows empty history and a way to discover events", async () => {
  history = async () => Response.json([]);
  await openBookings();
  expect(await screen.findByText("No bookings yet")).toBeVisible();
  expect(screen.getByRole("link", { name: "Discover events" })).toHaveAttribute("href", "/dashboard");
});

it("lets ADMIN manage their own confirmed bookings", async () => {
  role = "ADMIN";
  await openBookings();
  expect(await screen.findByRole("button", { name: "Cancel booking for Night Sessions" })).toBeEnabled();
});

it("disables cancellation for cancelled bookings and events at or after their start", async () => {
  const now = new Date().toISOString();
  history = async () => Response.json([
    cancelled,
    otherHistory("Started event", "CONFIRMED", now, userId),
  ]);
  await openBookings();
  expect(await screen.findByRole("button", { name: "Cancel booking for Night Sessions" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Cancel booking for Started event" })).toBeDisabled();
  expect(screen.getByText("Event has already started.")).toBeVisible();
  expect(cancellationCalls()).toHaveLength(0);
});

it("rechecks eligibility when the event starts while confirmation is open", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const startTime = Date.now() + 120_000;
  history = async () => Response.json([{ ...booking, event: { ...booking.event, dateTime: new Date(startTime).toISOString() } }]);
  const modal = await openConfirmation();
  expect(modal.getByRole("button", { name: "Confirm cancellation" })).toBeEnabled();
  vi.setSystemTime(startTime);
  act(() => window.dispatchEvent(new Event("focus")));
  expect(modal.getByRole("button", { name: "Confirm cancellation" })).toBeDisabled();
  expect(cancellationCalls()).toHaveLength(0);
});

it("allows dismissal without cancelling a booking", async () => {
  const modal = await openConfirmation();
  await userEvent.click(modal.getByRole("button", { name: "Keep booking" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(cancellationCalls()).toHaveLength(0);
});

it("prevents duplicate cancellation, reloads history, and sees restored seats when returning to Discover", async () => {
  let complete!: (response: Response) => void;
  cancellation = () => new Promise((resolve) => { complete = resolve; });
  const modal = await openConfirmation();
  await userEvent.click(modal.getByRole("button", { name: "Confirm cancellation" }));
  const pending = modal.getByRole("button", { name: "Cancelling…" });
  expect(pending).toBeDisabled();
  expect(modal.getByRole("button", { name: "Close dialog" })).toBeDisabled();
  fireEvent.submit(pending.closest("form")!);
  expect(cancellationCalls()).toHaveLength(1);
  expect(cancellationCalls()[0][1]?.method).toBe("POST");
  expect(cancellationCalls()[0][1]?.body).toBeUndefined();
  history = async () => Response.json([cancelled]);
  seats = 5;
  complete(Response.json(cancelled));
  expect(await screen.findByText("Booking cancelled")).toBeVisible();
  expect(await screen.findByText("Cancelled")).toBeVisible();
  expect(historyCalls()).toHaveLength(2);
  expect(screen.getByRole("button", { name: "Cancel booking for Night Sessions" })).toBeDisabled();
  await userEvent.click(screen.getByRole("link", { name: "Discover" }));
  expect(await screen.findByText("5 seats available")).toBeVisible();
});

it("shows a stale cancellation conflict and refreshes the booking status", async () => {
  cancellation = async () => {
    history = async () => Response.json([cancelled]);
    return Response.json({ error: "Booking is already cancelled." }, { status: 409 });
  };
  const modal = await openConfirmation();
  await userEvent.click(modal.getByRole("button", { name: "Confirm cancellation" }));
  expect(await modal.findByRole("alert")).toHaveTextContent("Booking is already cancelled.");
  await waitFor(() => expect(modal.getByRole("button", { name: "Confirm cancellation" })).toBeDisabled());
  expect(await screen.findByText("Cancelled")).toBeVisible();
});

it("reports a cancellation network error without treating the booking as cancelled", async () => {
  cancellation = async () => { throw new TypeError("Failed to fetch"); };
  const modal = await openConfirmation();
  await userEvent.click(modal.getByRole("button", { name: "Confirm cancellation" }));
  expect(await modal.findByRole("alert")).toHaveTextContent("Could not reach the server. Try again.");
  expect(modal.getByRole("button", { name: "Confirm cancellation" })).toBeEnabled();
  expect(screen.getByText("Confirmed")).toBeVisible();
});

it("retries a failed booking-history request", async () => {
  history = async () => Response.json({ error: "Internal server error." }, { status: 500 });
  await openBookings();
  expect(await screen.findByRole("alert")).toHaveTextContent("Internal server error.");
  history = async () => Response.json([booking]);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: "Night Sessions" })).toBeVisible();
});

it("ends the session when the cancellation endpoint rejects the token", async () => {
  cancellation = async () => Response.json({ error: "Invalid authentication token." }, { status: 401 });
  const modal = await openConfirmation();
  await userEvent.click(modal.getByRole("button", { name: "Confirm cancellation" }));
  expect(await screen.findByText("Your session expired. Sign in again.")).toBeVisible();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("filters booking history by status without retrieving it again", async () => {
  history = async () => Response.json([
    booking,
    otherHistory("Cancelled matinee", "CANCELLED", "2000-01-02T18:00:00.000Z", userId),
  ]);
  await openBookings();
  await screen.findByRole("article", { name: "Night Sessions" });
  const before = historyCalls().length;
  await userEvent.click(screen.getByRole("button", { name: "Cancelled (1)" }));
  expect(screen.getByRole("article", { name: "Cancelled matinee" })).toBeVisible();
  expect(screen.queryByRole("article", { name: "Night Sessions" })).not.toBeInTheDocument();
  expect(historyCalls()).toHaveLength(before);
});
