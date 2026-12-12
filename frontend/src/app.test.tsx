import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it } from "vitest";
import { App } from "./app";

function open(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

it.each([
  ["/login", "Sign in"],
  ["/register", "Create an account"],
  ["/dashboard", "Discover events"],
  ["/bookings", "My bookings"],
  ["/admin", "Admin dashboard"],
])("renders %s as its own destination", (path, heading) => {
  open(path);
  expect(screen.getByRole("heading", { level: 1, name: heading })).toBeVisible();
});

it("navigates from the event dashboard to My bookings", async () => {
  open("/dashboard");
  await userEvent.click(screen.getByRole("link", { name: "My bookings" }));
  expect(screen.getByRole("heading", { level: 1, name: "My bookings" })).toBeVisible();
});

it("gives unknown URLs a way back to events", () => {
  open("/missing");
  expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Back to events" })).toHaveAttribute("href", "/dashboard");
});
