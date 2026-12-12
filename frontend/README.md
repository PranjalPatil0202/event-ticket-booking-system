# Frontend

Encore is the React interface for the Event Ticket Booking System. Its foundation includes the event dashboard, My bookings, a separate admin dashboard, and sign-in and registration screens. Account submissions and protected data operations are reserved for the authentication and feature phases. No demo event or account records are supplied.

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
