import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
] as const)("restores a signed-in %s and the correct dashboard after refresh", async (role, heading) => {
  stubAuth("login", async () => loginResponse(role));
  const page = open("/login");
  await signIn();
  expect(await screen.findByRole("heading", { name: heading, level: 1 })).toBeVisible();
  expect(JSON.parse(String(authCalls()[0][1]?.body))).toEqual({ email, password });
  expect(localStorage.length).toBe(0);
  expect(Object.values(sessionStorage).join(" ")).not.toContain(password);
  page.unmount();
  open(role === "ADMIN" ? "/admin" : "/dashboard");
  expect(await screen.findByRole("heading", { name: heading, level: 1 })).toBeVisible();
  expect(authCalls()).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Account details" })).toHaveTextContent("Example Attendee");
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

it("clears the ADMIN session on logout and protects the dashboard again", async () => {
  stubAuth("login", async () => loginResponse("ADMIN"));
  open("/login");
  await signIn();
  await screen.findByRole("heading", { name: "Admin dashboard", level: 1 });
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByRole("heading", { name: "Admin sign in", level: 1 })).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "Admin dashboard" }));
  expect(screen.getByText("Sign in to continue.")).toBeVisible();
  expect(sessionStorage.length).toBe(0);
});

it.each([
  ["USER", "Discover events", "Sign in"],
  ["ADMIN", "Admin dashboard", "Admin sign in"],
] as const)("returns %s to its portal when the open session expires", async (role, dashboard, loginHeading) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  stubAuth("login", async () => loginResponse(role, exp));
  open("/login");
  await signIn();
  await screen.findByRole("heading", { name: dashboard, level: 1 });
  vi.setSystemTime(exp * 1000);
  act(() => window.dispatchEvent(new Event("focus")));
  expect(await screen.findByRole("heading", { name: loginHeading, level: 1 })).toBeVisible();
  expect(screen.getByText("Your session expired. Sign in again.")).toBeVisible();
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


it("opens the Eventora welcome screen with distinct attendee and admin sign-in destinations", async () => {
  open("/");
  expect(screen.getByRole("heading", { name: "How would you like to continue?", level: 1 })).toBeVisible();
  expect(screen.getByRole("link", { name: /attendee login/i })).toHaveAttribute("href", "/login");
  await userEvent.click(screen.getByRole("link", { name: /admin login/i }));
  expect(screen.getByRole("heading", { name: "Admin sign in", level: 1 })).toBeVisible();
});

it("uses the same login API and the persisted role from the admin sign-in screen", async () => {
  stubAuth("login", async () => loginResponse("ADMIN"));
  open("/admin/login");
  await signIn();
  expect(await screen.findByRole("heading", { name: "Admin dashboard", level: 1 })).toBeVisible();
  expect(authCalls()).toHaveLength(1);
  expect(authCalls()[0][0]).toBe("/api/auth/login");
  expect(screen.getByRole("link", { name: "Manage events" })).toHaveAttribute("href", "/admin/events");
  expect(screen.getByRole("link", { name: "Manage seats" })).toHaveAttribute("href", "/admin/seats");
});

it("can reveal and hide the typed password without changing it", async () => {
  open("/login");
  fill("Password", password);
  const input = screen.getByLabelText("Password", { exact: true });
  expect(input).toHaveAttribute("type", "password");
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(input).toHaveAttribute("type", "text");
  expect(input).toHaveValue(password);
  await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(input).toHaveAttribute("type", "password");
});

it("opens and closes mobile navigation with the keyboard and restores focus", async () => {
  stubAuth("login", async () => loginResponse("USER"));
  open("/login");
  await signIn();
  await screen.findByRole("heading", { name: "Discover events", level: 1 });
  const menu = screen.getByRole("button", { name: "Open navigation" });
  menu.focus();
  await userEvent.keyboard("{Enter}");
  expect(screen.getByRole("dialog", { name: "Navigation" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog", { name: "Navigation" })).not.toBeInTheDocument();
  expect(menu).toHaveFocus();
});

it("opens Explore and a read-only account for the authenticated user", async () => {
  stubAuth("login", async () => loginResponse("USER"));
  open("/login");
  await signIn();
  await userEvent.click(await screen.findByRole("link", { name: "Explore events" }));
  expect(screen.getByRole("heading", { name: "Explore events", level: 1 })).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "My account" }));
  expect(screen.getByRole("heading", { name: "My account", level: 1 })).toBeVisible();
  expect(screen.getByRole("main")).toHaveTextContent("Example Attendee");
  expect(screen.getByRole("main")).toHaveTextContent(email);
  expect(screen.getByRole("main")).toHaveTextContent("Attendee");
});

it("routes an ADMIN to event management, event creation and seat management", async () => {
  stubAuth("login", async () => loginResponse("ADMIN"));
  open("/login");
  await signIn();
  await userEvent.click(await screen.findByRole("link", { name: "Manage events" }));
  expect(screen.getByRole("heading", { name: "Manage events", level: 1 })).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "Create event" }));
  expect(screen.getByRole("heading", { name: "Create event", level: 1 })).toBeVisible();
  expect(screen.getByLabelText("Event start (local time)")).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "Manage seats" }));
  expect(screen.getByRole("heading", { name: "Manage seats", level: 1 })).toBeVisible();
});

it.each([
  ["ADMIN", "Admin dashboard", ["Admin dashboard", "Manage events", "Create event", "Manage seats", "My account"]],
  ["USER", "Discover events", ["Discover", "Explore events", "My bookings", "My account"]],
] as const)("shows the expected desktop sidebar for %s", async (role, heading, links) => {
  stubAuth("login", async () => loginResponse(role));
  open("/login");
  await signIn();
  await screen.findByRole("heading", { name: heading, level: 1 });

  const sidebar = within(screen.getByRole("complementary"));
  const menu = within(sidebar.getByRole("navigation", { name: "Main navigation" }));
  expect(menu.getAllByRole("link").map((link) => link.textContent)).toEqual(links);
  expect(sidebar.getByRole("button", { name: "Sign out" })).toBeVisible();
});

it("clears a stored session that expired while the page was closed", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const exp = Math.floor(Date.now() / 1000) + 60;
  stubAuth("login", async () => loginResponse("ADMIN", exp));
  const page = open("/login");
  await signIn();
  await screen.findByRole("heading", { name: "Admin dashboard", level: 1 });
  expect(sessionStorage.length).toBeGreaterThan(0);
  page.unmount();
  vi.setSystemTime(exp * 1000);

  open("/admin");
  expect(await screen.findByRole("heading", { name: "Admin sign in", level: 1 })).toBeVisible();
  expect(screen.getByText("Your session expired. Sign in again.")).toBeVisible();
  expect(sessionStorage.length).toBe(0);
});

it("discards corrupted stored authentication without granting route access", async () => {
  stubAuth("login", async () => loginResponse("ADMIN"));
  const page = open("/login");
  await signIn();
  await screen.findByRole("heading", { name: "Admin dashboard", level: 1 });
  const sessionKey = sessionStorage.key(0);
  expect(sessionKey).not.toBeNull();
  page.unmount();
  sessionStorage.setItem(sessionKey!, "{corrupted");

  open("/admin");
  expect(await screen.findByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
  expect(sessionStorage.getItem(sessionKey!)).toBeNull();
});

it("allows in-memory sign-in when browser tab storage is unavailable", async () => {
  const storage = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
    throw new DOMException("Storage disabled", "SecurityError");
  });
  try {
    stubAuth("login", async () => loginResponse("USER"));
    const page = open("/login");
    await signIn();
    await screen.findByRole("heading", { name: "Discover events", level: 1 });
    page.unmount();
    open("/dashboard");
    expect(await screen.findByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
  } finally {
    storage.mockRestore();
  }
});

it.each([
  [/attendee login/i, "Sign in"],
  [/admin login/i, "Admin sign in"],
] as const)("opens %s from the welcome page and returns there", async (option, loginHeading) => {
  open("/");
  await userEvent.click(screen.getByRole("link", { name: option }));
  expect(await screen.findByRole("heading", { name: loginHeading, level: 1 })).toBeVisible();
  await userEvent.click(screen.getByRole("link", { name: "Back" }));
  expect(await screen.findByRole("heading", { name: "How would you like to continue?", level: 1 })).toBeVisible();
});

it.each([
  ["USER", "Discover events", "Sign in"],
  ["ADMIN", "Admin dashboard", "Admin sign in"],
] as const)("sends %s to its portal when signing out from My account", async (role, dashboard, loginHeading) => {
  stubAuth("login", async () => loginResponse(role));
  open("/login");
  await signIn();
  await screen.findByRole("heading", { name: dashboard, level: 1 });
  await userEvent.click(screen.getByRole("link", { name: "My account" }));
  await userEvent.click(screen.getByRole("button", { name: "Log out" }));
  expect(await screen.findByRole("heading", { name: loginHeading, level: 1 })).toBeVisible();
  expect(sessionStorage.length).toBe(0);
});

it.each([
  ["USER", "Discover events", "/bookings", "My bookings"],
  ["ADMIN", "Admin dashboard", "/admin/events/new", "Create event"],
] as const)("retains the authorized %s page on refresh", async (role, dashboard, path, heading) => {
  stubAuth("login", async () => loginResponse(role));
  const page = open("/login");
  await signIn();
  await screen.findByRole("heading", { name: dashboard, level: 1 });
  await userEvent.click(screen.getByRole("link", { name: heading }));
  await screen.findByRole("heading", { name: heading, level: 1 });
  page.unmount();
  open(path);
  expect(await screen.findByRole("heading", { name: heading, level: 1 })).toBeVisible();
  expect(authCalls()).toHaveLength(1);
});
