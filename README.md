# Eventora

**Find your next event, reserve seats and manage bookings with inventory that stays accurate under concurrent requests.**

Eventora is a full-stack Event Ticket Booking System built for the Incubyte TDD assessment. Attendees discover upcoming events, book tickets and cancel eligible reservations. Administrators maintain the event catalogue and seat inventory.

[Live demo](https://eventora-beta-indol.vercel.app/) · [Backend health](https://eventora-backend-qqav.onrender.com/api/health) · [GitHub repository](https://github.com/PranjalPatil0202/event-ticket-booking-system) · [CI results](https://github.com/PranjalPatil0202/event-ticket-booking-system/actions/runs/49123866861)

[![CI](https://github.com/PranjalPatil0202/event-ticket-booking-system/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/PranjalPatil0202/event-ticket-booking-system/actions/runs/49123866861)
[![Commit 200 baseline](https://img.shields.io/badge/baseline-349_tests-196640)](docs/TEST_REPORT.md)
![React 19 and TypeScript](https://img.shields.io/badge/React_19-TypeScript-3178C6)
![PostgreSQL 18](https://img.shields.io/badge/database-PostgreSQL_18-336791)

## Screenshots

| Welcome | Discover events |
| --- | --- |
| ![Eventora welcome with attendee and admin sign-in choices](docs/screenshots/welcome-production.png) | ![Attendee dashboard with upcoming events and search filters](docs/screenshots/discover-events-production.png) |
| Choose a portal or register an attendee account. | Combine text, UTC date and price filters. |
| **My Bookings** | **Admin sign-in** |
| ![Empty booking history for a dedicated test attendee](docs/screenshots/my-bookings-production.png) | ![Administrator sign-in screen with blank fields](docs/screenshots/admin-sign-in-production.png) |
| Booking history for a newly registered test account. | Entry point for separately provisioned administrators. |

All four images are production browser captures from the 13 December 2026 smoke test at 1440 × 1000. The signed-in views use a dedicated test identity. The catalogue had no upcoming events during that check.

## Contents

- [Live Demo & Test Credentials](#live-demo--test-credentials)
- [Features](#features)
- [Technology stack](#technology-stack)
- [System architecture](#system-architecture)
- [Getting started](#getting-started)
- [Running tests](#running-tests)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [TDD approach](#tdd-approach)
- [Design decisions and trade-offs](#design-decisions-and-trade-offs)
- [Assumptions and known limitations](#assumptions-and-known-limitations)
- [My AI Usage](#my-ai-usage)
- [Assessment deliverables](#assessment-deliverables)

## Live Demo & Test Credentials

**Live application** · [Open Eventora](https://eventora-beta-indol.vercel.app/)

| Role | Email | Password |
| --- | --- | --- |
| Admin | [admin@gmail.com](mailto:admin@gmail.com) | `Admin@123` |
| User | [user@gmail.com](mailto:user@gmail.com) | `User@123` |

These are dedicated demo accounts for assessment purposes. The application uses fictional test data.

## Features

| Attendee | Administrator |
| --- | --- |
| Register, sign in and resume the session after a tab refresh. | Sign in to a separate dashboard and manage upcoming events. |
| Discover upcoming events, including sold-out entries. Filter by name, venue, category, date and price. | Create and edit events, add seats and delete events without booking history. |
| Book available tickets and see the stored total in My Bookings. Cancel a confirmed booking before the event starts. | Restore local create and edit drafts. Review the current event when an edit conflicts with a newer change. |

**Security and reliability.** Strict request validation, bcrypt password hashing, signed one-hour JWTs and server-side role checks protect the API. Booking, cancellation and inventory changes use PostgreSQL transactions. Version checks protect edits, and mutation receipts prevent duplicate bookings and seat additions when a request is retried with the same key.

Reviewers can register an attendee account on the [live demo](https://eventora-beta-indol.vercel.app/). Use the [local administrator procedure](#provision-an-application-administrator) to exercise admin flows. The [test report](docs/TEST_REPORT.md#live-production-verification) distinguishes locally tested mutations from production smoke checks.

## Technology stack

Versions come from the package lockfiles and the verified local runtime.

| Technology | Version | Purpose and rationale |
| --- | --- | --- |
| React, TypeScript, React Router | 19.3.1, 7.0.2, 7.18.7 | Typed UI and API contracts with separate attendee and admin routes. |
| Tailwind CSS | 4.3.5 | Shared styles and responsive layouts with a small set of Eventora tokens. |
| Vite | 8.4.2 | Frontend development server, local API proxy and production bundle. |
| Node.js and Express | 22.21.1, 5.3.0 | ESM runtime and a lightweight HTTP routing and middleware stack. |
| PostgreSQL and Prisma ORM | 18.3, 6.12.0 | Relational constraints, decimal storage, versioned migrations and typed queries. |
| Zod | 4.6.7 | Strict runtime validation at the request boundary. |
| jsonwebtoken and bcryptjs | 9.0.3, 3.0.3 | HS256 authentication and one-way password hashing. |
| Vitest, Supertest and React Testing Library | 5.1.2, 7.3.2, 16.3.3 | Database-backed HTTP tests and user-facing component tests. |
| GitHub Actions | [Workflow](.github/workflows/ci.yml) | Runs both test suites, typechecks and builds with isolated PostgreSQL. |
| Render and Vercel | [Deployment guide](DEPLOYMENT.md) | Hosts Express and the React app with same-origin API access. |

## System architecture

~~~mermaid
flowchart LR
    UI["React frontend on Vercel"] -->|"/api over HTTPS"| HTTP["Express on Render<br/>Routes, middleware and controllers"]
    HTTP --> S["Services<br/>Business rules and transactions"]
    S --> R["Repositories<br/>Queries and row locks"]
    R --> P["Prisma Client"]
    P --> DB[("PostgreSQL")]
~~~

Vercel [forwards `/api/*` to Render](frontend/vercel.json) before falling back to `index.html` for browser routes. Locally, Vite forwards `/api` to Express. The browser uses a relative API URL in both environments.

Routes attach authentication, authorization and parsers. Controllers validate inputs and map results to HTTP. The booking service owns purchase and cancellation rules, while the event repository owns the queries that lock event rows. This single-responsibility split keeps HTTP concerns away from persistence. Shared serializers keep decimal and UTC response formatting consistent, and repositories accept the active transaction client so the service can make related writes atomic.

## Getting started

### 1. Install prerequisites and clone

Use Node.js **22.12+ on 22.x**, bundled npm, Git and a local PostgreSQL **18.x** server with `psql`. The verified versions are Node **22.21.1**, npm **10.9.4**, Git for Windows **2.52.0** and PostgreSQL **18.3**. Ensure the PostgreSQL service is running.

The commands use PowerShell and identify the working directory. On macOS or Linux, use `npm` and `cp` in place of `npm.cmd` and `Copy-Item`. The migration block can also run in `pwsh`.

~~~powershell
node --version
npm.cmd --version
git --version
psql --version

git clone https://github.com/PranjalPatil0202/event-ticket-booking-system.git
Set-Location event-ticket-booking-system
~~~

### 2. Create separate local databases

From any terminal, connect as the administrator of a fresh local PostgreSQL instance. On Windows, add the PostgreSQL `bin` directory to `PATH` if `psql` is unavailable.

~~~powershell
psql -h localhost -U postgres -d postgres -W
~~~

Paste the following into `psql`. Each `\password` command prompts for a separate local password.

~~~sql
CREATE ROLE booking_dev LOGIN;
\password booking_dev
CREATE ROLE booking_test LOGIN;
\password booking_test
CREATE DATABASE event_ticket_booking OWNER booking_dev;
CREATE DATABASE event_ticket_booking_test OWNER booking_test;
REVOKE CONNECT ON DATABASE event_ticket_booking FROM PUBLIC;
REVOKE CONNECT ON DATABASE event_ticket_booking_test FROM PUBLIC;
\q
~~~

### 3. Configure, migrate and start the backend

From the **repository root**, run the following. Use fresh local template copies.

~~~powershell
Set-Location backend
npm.cmd ci
Copy-Item .env.example .env
Copy-Item .env.test.example .env.test
node -e "const fs=require('node:fs');for(const file of ['.env','.env.test']){const secret=require('node:crypto').randomBytes(32).toString('hex');fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/^JWT_SECRET=.*$/m,'JWT_SECRET='+secret))}"
~~~

Edit `DATABASE_URL` in each ignored file. Replace the placeholder with the corresponding local password. Percent-encode reserved characters in the password. Keep `JWT_EXPIRES_IN=1h` and use the separate secrets generated above.

| File | Local database URL pattern |
| --- | --- |
| `backend/.env` | `postgresql://booking_dev:YOUR_URL_ENCODED_PASSWORD@localhost:5432/event_ticket_booking?schema=public` |
| `backend/.env.test` | `postgresql://booking_test:YOUR_URL_ENCODED_PASSWORD@localhost:5432/event_ticket_booking_test?schema=public` |

From **`backend/`**, generate Prisma Client and deploy the four migrations to both local databases. This block reads each file directly and rejects unexpected hosts, database names and schemas.

~~~powershell
npm.cmd exec -- prisma generate --schema prisma/schema.prisma

@'
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parse } from "dotenv";

for (const [file, database] of [
  [".env", "event_ticket_booking"],
  [".env.test", "event_ticket_booking_test"],
]) {
  const connection = parse(readFileSync(file)).DATABASE_URL;
  const url = new URL(connection);
  if (!["postgresql:", "postgres:"].includes(url.protocol) ||
      !["localhost", "127.0.0.1"].includes(url.hostname) ||
      url.pathname !== "/" + database ||
      (url.searchParams.get("schema") ?? "public") !== "public") {
    throw new Error("Unexpected local database target in " + file);
  }
  const result = spawnSync(process.execPath, [
    "node_modules/prisma/build/index.js", "migrate", "deploy",
    "--schema", "prisma/schema.prisma",
  ], { stdio: "inherit", env: { ...process.env, DATABASE_URL: connection } });
  if (result.error || result.status !== 0) process.exit(result.status ?? 1);
}
'@ | node --input-type=module

npm.cmd run dev
~~~

Leave the server running. From a second terminal, `Invoke-RestMethod http://localhost:5000/api/health` checks HTTP liveness. Use `curl http://localhost:5000/api/health` in a POSIX shell.

### 4. Start the frontend and register

In a second terminal at the **repository root**, run:

~~~powershell
Set-Location frontend
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev
~~~

Open [the local app](http://localhost:5173/), choose **Create an attendee account**, then sign in with that account. Registration assigns `USER`. The [frontend template](frontend/.env.example) defaults to `/api` and proxies to `http://localhost:5000`. Update `API_PROXY_TARGET` if you change the backend port.

Fresh-checkout verification used a temporary PostgreSQL 18.3 instance and temporary ports. Both installs, client generation, all four migrations on both databases, server startup, Vite forwarding, attendee registration and administrator provisioning were exercised. The automated replay supplied generated credentials to the same local database roles instead of using interactive password prompts. [Verification details](docs/TEST_REPORT.md#fresh-checkout-setup)

### Provision an application administrator

1. Register a dedicated **local** account. Copy its UUID and normalized email from the `POST /api/auth/register` response. The browser Network tab shows these in the response.
2. Connect to the local development database using `psql -h localhost -U booking_dev -d event_ticket_booking -W`. Run `SELECT current_database();` and confirm `event_ticket_booking`.
3. In `psql`, replace both example values below. Verify exactly one returned row matches the account and shows `ADMIN`. Run `COMMIT;` to apply it or `ROLLBACK;` to discard it.

~~~sql
\set ON_ERROR_STOP on
\set admin_id 'd3abd267-d83a-4a75-9707-c57c890e7ed2'
\set admin_email 'local-admin@example.invalid'
BEGIN;
UPDATE public."User"
SET "role" = 'ADMIN'
WHERE "id" = :'admin_id'::uuid
  AND "email" = :'admin_email'
  AND "role" = 'USER'
RETURNING "id", "email", "role";
~~~

4. Sign out, return to the welcome page and choose **Admin login**. A fresh login issues a JWT for the new role. Keep passwords and database credentials private.

### Backend configuration and HTTP errors

See the [environment variables, trusted proxy settings and shared errors](docs/API_REFERENCE.md#backend-configuration-and-http-errors). The backend validates its required settings on startup. Test setup reads `DATABASE_URL` directly from the separate `.env.test` file.

## Running tests

Run each block from the named directory. The backend suite imports Express in-process and requires the migrated **test database**. The frontend suite uses jsdom and needs no running API.

**`backend/`**

~~~powershell
npm.cmd test
npm.cmd run test:coverage
npm.cmd run typecheck
npm.cmd run build
npm.cmd start
~~~

`npm.cmd start` launches the built server. Stop the development server first if both use the same port.

**`frontend/`**

~~~powershell
npm.cmd test
npm.cmd test -- --coverage
npm.cmd run typecheck
npm.cmd run build
~~~

Commit 200 recorded **220 backend + 129 frontend = 349 passing tests** in its verified baseline. Both GitHub Actions jobs completed successfully. Measured V8 statement coverage for this revision was **92.32% backend** and **92.84% frontend**. The [test report](docs/TEST_REPORT.md) records all coverage metrics, the initial frontend coverage failures, the successful standalone rerun and live verification. [Commit 200 CI](https://github.com/PranjalPatil0202/event-ticket-booking-system/actions/runs/49123866861)

## API reference

Use `Content-Type: application/json` for JSON bodies and `Authorization: Bearer <JWT>` on protected requests. An invalid or missing token on a protected endpoint produces `401` with `WWW-Authenticate: Bearer`. Validation errors return JSON such as `{"error":"Invalid Idempotency-Key."}`.

| Method | Endpoint | Access | Purpose and success |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | Create an attendee, `201` |
| POST | `/api/auth/login` | Public | Return JWT and public user fields, `200` |
| GET | `/api/events` | USER, ADMIN | List upcoming events, `200` |
| GET | `/api/events/search` | USER, ADMIN | Filter upcoming events, `200` |
| POST | `/api/events` | ADMIN | Create an event, `201` |
| PUT | `/api/events/:id` | ADMIN | Replace editable event fields, `200` |
| DELETE | `/api/events/:id` | ADMIN | Delete an event without booking history, `204` |
| POST | `/api/events/:id/add-seats` | ADMIN | Increase seat inventory, `200` |
| POST | `/api/events/:id/book` | USER, ADMIN | Reserve tickets, `201` |
| GET | `/api/bookings/me` | USER, ADMIN | Return the caller's booking history, `200` |
| POST | `/api/bookings/:id/cancel` | USER, ADMIN | Cancel an eligible booking, `200` |

**Health.** `GET /api/health` is public and returns `200 {"status":"ok"}`. It checks HTTP liveness.

See the [complete API reference](docs/API_REFERENCE.md) for request and response examples, filters, status codes and mutation headers.

## Project structure

~~~text
.
├── .github/workflows/ci.yml    Backend and frontend verification
├── backend/
│   ├── prisma/                 Schema and four SQL migrations
│   ├── src/
│   │   ├── routes/             Endpoint and middleware mapping
│   │   ├── controllers/        Request validation and HTTP responses
│   │   ├── middleware/         Authentication, role checks and parser errors
│   │   ├── validators/         Zod schemas and mutation headers
│   │   ├── services/           Business rules and transaction orchestration
│   │   ├── repositories/       Prisma queries and PostgreSQL locks
│   │   └── serializers/        API response formatting
│   └── tests/                  HTTP and PostgreSQL integration tests
├── frontend/
│   ├── public/                 Eventora illustrations and font assets
│   └── src/                    Routes, API client, features, components and tests
├── docs/                      API reference, test report and screenshots
├── prompts/                   AI conversation submission material
└── DEPLOYMENT.md              Render and Vercel setup
~~~

## TDD approach

**Red → Green → Refactor.** New behavior started with tests that failed for the intended reason. The smallest functional change made them pass. Refactoring followed when it improved a boundary while preserving behavior. Tests for already working behavior were added as regressions. Later Eventora redesign tests were written first during development and consolidated with the implementation in the [frontend finalization commit](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/5d2bcc558662d45a131c0b6d92282caf30504ba3).

| Behavior | Representative history |
| --- | --- |
| Registration | [RED `d81ad48`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/d81ad48ed48f6ba47c446f988b41d71a878d4176) recorded ten route failures. [GREEN `46b9942`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/46b9942b7a71cb38a82ca94fa586b8b4fdc8cf34) recorded 15 passing tests. |
| Event creation | [RED `8f81fb8`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/8f81fb83cb63b269eceb1914f7c462141d85e45d) required authentication. [GREEN `82b1f11`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/82b1f11e2c5f9814d39cd9fffd09bf483e8093f1) enforced it. |
| Ticket booking | [RED `df814f9`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/df814f9718d0d3f1f074483d203bfdc275a24553) specified transactional purchases. [GREEN `06970bf`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/06970bf8f8fc78be3e988304dc075ac3a5a90771) implemented them and protected event history. |
| Cancellation | [RED `4ec6a32`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/4ec6a32b85d88a69fd2acef1c1d91dfd08d03b74) specified atomic cancellation and inventory restoration. [GREEN `fb7e256`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/fb7e256bae5d34572f290e44915df9c78a077fc5) implemented both. |
| Concurrency and reliability | [RED `2be5838`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/2be583804b4c577bd1d0e881a4d559c5046e0be6) reproduced integration failures. [GREEN `18c8ecf`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/18c8ecf3f01e1d63db28509f12b8a4b19505ca1a) fixed them. |

[The test report](docs/TEST_REPORT.md) maps current evidence to business rules and concurrency scenarios.

## Design decisions and trade-offs

| Decision | Why it matters |
| --- | --- |
| Event-row locking and transactions | Booking, cancellation, add-seats, event edits and deletion lock the same event row. If two requests compete for one seat, the second reads the inventory after the first transaction commits. A rejected or failed write leaves seats and booking records consistent. |
| Booking history and cancellation | A confirmed booking can be cancelled only by its owner before the event starts. The status change and exact seat restoration commit together. Restrictive booking foreign keys preserve confirmed and cancelled history. |
| Decimal money and price snapshots | Prices cross the API as decimal strings. PostgreSQL stores event prices in `DECIMAL(12,2)` and booking totals in `DECIMAL(22,2)`. Buying two ₹1250.50 tickets stores `"2501.00"`. Booking history reads that stored total. |
| Unique event codes | The API trims and uppercases codes before PostgreSQL enforces uniqueness. Therefore `" conf-2035 "` and `"CONF-2035"` conflict even during concurrent creation or editing. |
| Idempotency keys | Booking and add-seats store a successful receipt in the same transaction as the mutation. The same user, operation, key and payload get the original result. A different payload with the same key gets `409`. |
| Optimistic edits | The browser sends the quoted event version in `If-Match`. The database advances `updatedAt` monotonically, and the backend checks the version under the event lock. Stale writes return `412` and the dashboard refreshes. |
| JWT, sessions and drafts | Express verifies the signed role on protected requests. The tab keeps the JWT, public user fields and event drafts in `sessionStorage` for refresh recovery. Logout and expiry clear them. An edit draft retains its original version. |
| Isolated verification | Integration tests use database-specific guards, independent connections for lock checks and fixtures that are removed after each suite. Their setup never falls back to the development database URL. |

## Assumptions and known limitations

- **Event lifecycle.** Listing, search and the admin UI show strictly upcoming events, including sold-out entries. Search date bounds use UTC, while event times and admin form inputs use browser-local time. Creation and rescheduling require a future start.
- **Booking history and seats.** Once any booking exists, including a cancelled booking, deletion returns `409` and PUT permits changes to name, venue and category only. The dedicated ADMIN add-seats endpoint can increase inventory before the start, including for events with bookings. It leaves enough integer capacity for all outstanding confirmed tickets to be restored.
- **Session and scale.** Scripts on the same origin can read `sessionStorage`, so XSS could expose a token or draft. JWTs expire after one hour without a refresh or revocation flow. Authentication limits are process-local, and event and booking lists are unpaginated.
- **Hosting.** The demo PostgreSQL database is scheduled to expire on **12 January 2027**. Render Free services can sleep after 15 minutes idle and take about a minute to wake. Eventora's frontend requests time out after 10 seconds, so the first action can time out during wake-up. Check API reachability before retrying. [Render Free tier limits](https://render.com/docs/free#spinning-down-on-idle)
- **Production verification.** Admin mutations, successful booking and cancellation, successful idempotency replay and `If-Match` forwarding await a dedicated live admin and event fixture. The automated and live results are recorded separately. [Test report](docs/TEST_REPORT.md#live-production-verification)
- **Assessment review.** The project implements the 11 agreed endpoints. The original Incubyte brief was unavailable for an independent compliance comparison.

Future improvements include pagination for large histories, shared rate limiting for multiple API instances and disposable deployment environments for complete browser verification.

## My AI Usage

### AI Tools Used

- **ChatGPT** helped with requirement analysis, project planning, technical guidance, implementation report reviews, edge cases and deployment assistance.
- **Claude** assisted with project development.
- **Codex** helped implement the application, write tests first, debug, refactor, run integration tests and prepare documentation.

### My Contribution

I actively contributed to the planning, design, development and verification of Eventora.

- Designed the frontend UI, including the colour theme, layouts, navigation and user experience.
- Defined project requirements and made key technical, architectural and design decisions.
- Reviewed AI-generated code and implementation reports, identified issues and suggested improvements.
- Guided the TDD process by identifying business rules, edge cases and expected behaviour.
- Reviewed test results and ensured that the implementation aligned with the project requirements.
- Configured the production deployment using Render and Vercel.
- Manually tested the deployed application and verified its functionality.

I used AI tools to assist with implementation, guided the development process, reviewed the results and took responsibility for the project's decisions and final outcome.

### Personal Reflection

This project helped me understand that AI can speed up software development, but its suggestions must still be reviewed and tested. I learned the importance of TDD, clean architecture, handling edge cases and verifying functionality before deployment.

Going forward, I want to improve my ability to write, debug and review code independently while using AI as a supporting tool.

### AI Conversation History

AI conversation histories are linked in the [prompts directory](prompts/README.md).

Early AI-assisted commits used a generic GitHub noreply address for the Codex co-author trailer. That address could attribute contributions to an unrelated account. Later commits use `codex@example.invalid` and `chatgpt@example.invalid`. Earlier commits remain intact as part of the project history. [Early registration commit](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/d81ad48ed48f6ba47c446f988b41d71a878d4176) · [Later CI and deployment commit](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/0a3d399af49bfd8db4a9cb30cc47ae8c47fd6d55)

## Assessment deliverables

- [Test and production verification report](docs/TEST_REPORT.md)
- [API examples and contracts](docs/API_REFERENCE.md)
- [Deployment instructions](DEPLOYMENT.md)
- [Original AI conversation export and share-link inventory](prompts/README.md)
