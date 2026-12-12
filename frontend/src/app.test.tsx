import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./app";
import type { Role } from "./api/contracts";

const password = "test-password";
const email = "attendee@example.com";
const id = "a11cfff3-98e0-48c7-bea2-fb04b9172c8e";
const transport = vi.fn<typeof fetch>();
const authCalls = () => transport.mock.calls.filter(([url]) => String(url).includes("/api/auth/"));

beforeEach(() => {
  transport.mockReset();
  transport.mockImplementation(async (url) => {
    if (String(url) === "/api/health") return Response.json({ status: "ok" });
    if (String(url) === "/api/events" || String(url) === "/api/bookings/me") return Response.json([]);
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", transport);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function open(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

function stubAuth(path: "login" | "register", handler: () => Promise<Response>) {
  const fallback = transport.getMockImplementation()!;
  transport.mockImplementation((url, options) =>
    String(url) === "/api/auth/" + path ? handler() : fallback(url, options));
}

function loginResponse(role: Role, exp = Math.floor(Date.now() / 1000) + 3600) {
  const user = { id, name: "Example Attendee", email, role };
  const payload = btoa(JSON.stringify({ sub: id, role, iat: exp - 3600, exp })).replace(/=+$/, "");
  return Response.json({ token: "eyJhbGciOiJIUzI1NiJ9." + payload + ".test-signature", user });
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
}

function signIn() {
  fill("Email", " ATTENDEE@EXAMPLE.COM ");
  fill("Password", password);
  return userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

it.each([
  ["/login", "Sign in"],
  ["/register", "Create an account"],
])("renders %s as its own destination", (path, heading) => {
  open(path);
  expect(screen.getByRole("heading", { level: 1, name: heading })).toBeVisible();
});

it.each(["/dashboard", "/bookings", "/admin"])("protects %s when signed out", async (path) => {
  open(path);
  expect(await screen.findByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
  expect(screen.getByText("Sign in to continue.")).toBeVisible();
});

it("validates registration and focuses the first invalid field", async () => {
  open("/register");
  fill("Name", "  ");
  fill("Email", "invalid");
  fill("Password", "123");
  fill("Confirm password", "different");
  await userEvent.click(screen.getByRole("button", { name: "Create an account" }));
  expect(screen.getByText("Enter your name.")).toBeVisible();
  expect(screen.getByText("Enter a valid email address.")).toBeVisible();
  expect(screen.getByText("Use at least eight characters.")).toBeVisible();
  expect(screen.getByText("Passwords do not match.")).toBeVisible();
  expect(screen.getByLabelText("Name")).toHaveFocus();
  expect(authCalls()).toHaveLength(0);
});

it("validates the bcrypt byte limit at login", async () => {
  open("/login");
  fill("Email", email);
  fill("Password", "é".repeat(37));
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(screen.getByText("Use at most 72 UTF-8 bytes.")).toBeVisible();
  expect(authCalls()).toHaveLength(0);
});

it("registers without sending confirmation and prefills the login email", async () => {
  stubAuth("register", async () => Response.json({ id, name: "Example Attendee", email, role: "USER" }, { status: 201 }));
  open("/register");
  fill("Name", "  Example Attendee  ");
  fill("Email", " ATTENDEE@EXAMPLE.COM ");
  fill("Password", password);
  fill("Confirm password", password);
  await userEvent.click(screen.getByRole("button", { name: "Create an account" }));
  expect(await screen.findByText("Account created. Sign in to continue.")).toBeVisible();
  expect(screen.getByLabelText("Email")).toHaveValue(email);
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(authCalls()).toHaveLength(1);
  const [url, options] = authCalls()[0];
  expect(url).toBe("/api/auth/register");
  expect(options?.method).toBe("POST");
  expect(JSON.parse(String(options?.body))).toEqual({ name: "Example Attendee", email, password });
});

it("shows the duplicate email error on the registration form", async () => {
  stubAuth("register", async () => Response.json({ error: "Email is already registered." }, { status: 409 }));
  open("/register");
  fill("Name", "Example Attendee");
  fill("Email", email);
  fill("Password", password);
  fill("Confirm password", password);
  await userEvent.click(screen.getByRole("button", { name: "Create an account" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Email is already registered.");
});

it.each([
  ["USER", "Discover events"],
  ["ADMIN", "Admin dashboard"],
] as const)("redirects a signed-in %s to the correct dashboard", async (role, heading) => {
  stubAuth("login", async () => loginResponse(role));
  open("/login");
  await signIn();
  expect(await screen.findByRole("heading", { name: heading, level: 1 })).toBeVisible();
  expect(JSON.parse(String(authCalls()[0][1]?.body))).toEqual({ email, password });
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
});

it("lets a signed-in USER navigate to My bookings and denies the admin route", async () => {
  stubAuth("login", async () => loginResponse("USER"));
  open("/login");
  await signIn();
  expect(await screen.findByRole("heading", { name: "Discover events", level: 1 })).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "My bookings" }));
  expect(screen.getByRole("heading", { name: "My bookings", level: 1 })).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "Admin dashboard" }));
  expect(screen.getByRole("heading", { name: "Access denied", level: 1 })).toBeVisible();
});

it("clears the session on logout and protects the dashboard again", async () => {
  stubAuth("login", async () => loginResponse("ADMIN"));
  open("/login");
  await signIn();
  await screen.findByRole("heading", { name: "Admin dashboard", level: 1 });
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(screen.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "Admin dashboard" }));
  expect(screen.getByText("Sign in to continue.")).toBeVisible();
});

it("ends the session when the token expires while the app is open", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  stubAuth("login", async () => loginResponse("USER", exp));
  open("/login");
  await signIn();
  await screen.findByRole("heading", { name: "Discover events", level: 1 });
  vi.setSystemTime(exp * 1000);
  act(() => window.dispatchEvent(new Event("focus")));
  expect(await screen.findByText("Your session expired. Sign in again.")).toBeVisible();
});

it.each([
  [401, "Invalid email or password.", "Invalid email or password."],
  [429, "Too many requests. Try again later.", "Too many requests. Try again in 25 seconds."],
  [0, "", "Could not reach the server. Try again."],
])("reports a failed login (%s) without starting a session", async (status, message, expected) => {
  stubAuth("login", async () => {
    if (status === 0) throw new TypeError("Failed to fetch");
    return Response.json({ error: message }, { status, headers: { "Retry-After": "25" } });
  });
  open("/login");
  await signIn();
  expect(await screen.findByRole("alert")).toHaveTextContent(expected);
  expect(screen.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
});

it("allows one login request while submission is pending", async () => {
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>((complete) => { resolve = complete; });
  stubAuth("login", () => pending);
  open("/login");
  await signIn();
  const button = screen.getByRole("button", { name: "Signing in…" });
  expect(button).toBeDisabled();
  fireEvent.submit(button.closest("form")!);
  expect(authCalls()).toHaveLength(1);
  resolve(loginResponse("USER"));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Discover events", level: 1 })).toBeVisible());
});

it("gives unknown URLs a way back to events", () => {
  open("/missing");
  expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Back to events" })).toHaveAttribute("href", "/dashboard");
});
