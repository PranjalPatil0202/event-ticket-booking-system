# Frontend

Encore is the React interface for the Event Ticket Booking System. Its foundation includes the event dashboard, My bookings, a separate admin dashboard, and sign-in and registration screens. Registration and sign-in use the real Express API. The event dashboard uses the live search and booking APIs. My Bookings shows owner-only history and supports cancellation. The Admin Dashboard manages upcoming events and inventory through the existing admin APIs. No demo event or account records are supplied.

## Start locally

Start the backend using the [repository setup](../README.md#local-setup). From this directory, on Node.js 22.21 or later on the 22.x line:

```powershell
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev
```

The Vite server normally listens at `http://localhost:5173`. The browser sends API calls to `/api` on that origin, which Vite proxies to `API_PROXY_TARGET`. The status indicator calls the real `GET /api/health` endpoint. The endpoint checks HTTP liveness only.

Set `API_PROXY_TARGET` if the backend runs somewhere other than `http://localhost:5000`. `VITE_API_URL` configures the browser-visible base URL and defaults to `/api`. Keep secrets out of Vite variables.

For a deployed build, serve the SPA with an `index.html` fallback for frontend routes and forward `/api/*` to Express on the same origin. An absolute cross-origin API URL would also require an explicit CORS policy on the serving infrastructure. The local Vite proxy is not part of the static build.

## Checks

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
npm.cmd run preview
```

`src/api` contains the fetch client and backend DTOs. `src/components` contains the shell and reusable UI components. `src/pages` contains the route screens. Theme tokens and shared styles live in `src/styles.css`.

## Authentication

Public registration creates a USER account and then opens sign-in. Sign-in routes USER accounts to the event dashboard and ADMIN accounts to the admin dashboard. Session and role guards run before protected pages render. Express remains responsible for JWT signature verification and access to protected data.

The JWT stays in React memory for this tab. Refreshing or closing the page discards it. Logout drops the local token, and the app ends the session when the JWT expires. There is no token refresh or server-side revocation, so a copied token remains valid until its server expiry. The expiry and role checks in the interface do not verify the signature. Memory-only storage avoids persistence in Web Storage, but scripts executing on the page can still act on the session. Serve production traffic over HTTPS and keep passwords and tokens out of logs.

## Event discovery and booking

The dashboard lists real upcoming events and combines the submitted name, venue, category, date and price filters through the search API. Date bounds cover full UTC days. Event times display in the browser's local timezone. Prices use the API's decimal strings without assuming a currency.

The booking dialog estimates the total using integer hundredths. Confirmation uses the server's stored total. The dashboard reloads availability after a successful booking or a server-side inventory conflict, and a rejected JWT returns the user to sign-in.

## Booking history and cancellation

My Bookings preserves the server's history order and displays the original stored total for both confirmed and cancelled bookings. A confirmed booking can be cancelled before the event starts. The dialog asks for confirmation, and the history reloads after success or a conflict. Discover fetches current inventory when opened again, including seats restored by cancellation.

## Admin event management

ADMIN accounts can create, edit, delete and add seats to upcoming events. The form uses UTC for event start input, and editing preserves the full timestamp precision. The server enforces unique event codes, protected fields and deletion restrictions for events with booking history, and the inventory limit for seat increases. The event list does not expose booking-history metadata. Discover and My Bookings remain available to ADMIN accounts.
