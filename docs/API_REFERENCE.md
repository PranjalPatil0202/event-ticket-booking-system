# Eventora API reference

For the endpoint and role matrix, see [API reference in the README](../README.md#api-reference). Local requests go to `http://localhost:5000`. Hosted browser requests use the [Vercel same-origin path](../DEPLOYMENT.md#3-configure-vercel-and-the-same-origin-api-path).

Send `Content-Type: application/json` for JSON bodies. Protected endpoints require `Authorization: Bearer <JWT>`. `GET /api/health` is public and returns `200 {"status":"ok"}` for HTTP liveness.


## Backend configuration and HTTP errors

Start the backend with a PostgreSQL `DATABASE_URL`, a `JWT_SECRET` of at least 32 bytes, and `JWT_EXPIRES_IN=1h`. The server validates these settings and the optional `PORT` before listening. Store actual credentials and secrets outside Git. The [development](../backend/.env.example) and [test](../backend/.env.test.example) templates contain placeholders. Test setup requires its database URL directly from `.env.test`.

Protected endpoints send `WWW-Authenticate: Bearer` for missing or invalid credentials. JSON endpoints return `415` with `{"error":"Unsupported JSON charset or encoding."}` when a request declares an unsupported charset or content encoding. Malformed and oversized JSON continue to return `400`. Unexpected server errors return a generic `500`.

Registration and login each have a separate per-client fixed-window limit. Attempts count even if validation or authentication fails. Requests over the limit receive `429`, `Retry-After`, and `{"error":"Too many requests. Try again later."}`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5000` | HTTP port. |
| `DATABASE_URL` | Required | PostgreSQL URL for the selected environment. |
| `JWT_SECRET` | Required | Random signing secret of at least 32 bytes. |
| `JWT_EXPIRES_IN` | Required | Set to `1h`. |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | `900` | Length of each endpoint's limit window in seconds. |
| `AUTH_REGISTER_RATE_LIMIT` | `5` | Registration attempts allowed per client per window. |
| `AUTH_LOGIN_RATE_LIMIT` | `10` | Login attempts allowed per client per window. |
| `TRUSTED_PROXY_CIDRS` | empty | Comma-separated proxy IP addresses or CIDRs. Leave empty for direct connections. |

A deployment behind proxies must allowlist only its own trusted hops and ensure the edge proxy sanitizes incoming forwarding headers. With an empty allowlist, the backend uses the direct socket address. Limit counters are stored per process and reset when it restarts. Deployments requiring a global limit across replicas need to enforce it at shared ingress or use a shared rate-limit store.

## Endpoint examples

### Registration and login

Register with `POST /api/auth/register`:

```json
{"name":"Example Attendee","email":"attendee@example.com","password":"<your-unique-password>"}
```

The `201` response contains only public account fields:

```json
{"id":"a11cfff3-98e0-48c7-bea2-fb04b9172c8e","name":"Example Attendee","email":"attendee@example.com","role":"USER"}
```

Names are trimmed. Email is trimmed and lowercased before validation and storage. Registration requires at least eight password characters and limits passwords to 72 UTF-8 bytes. Invalid fields, extra fields or a supplied role return `400`. PostgreSQL enforces unique email addresses, including concurrent requests, and duplicates return `409`.

Sign in with `POST /api/auth/login`:

```json
{"email":"attendee@example.com","password":"<your-unique-password>"}
```

The `200` response combines the signed token and the same public user fields:

```json
{
  "token": "<signed-jwt>",
  "user": {
    "id": "a11cfff3-98e0-48c7-bea2-fb04b9172c8e",
    "name": "Example Attendee",
    "email": "attendee@example.com",
    "role": "USER"
  }
}
```

Login accepts a normalized email and a nonempty password of at most 72 UTF-8 bytes. Both an unknown email and an incorrect password return `401 {"error":"Invalid email or password."}`. Tokens use HS256, expire after one hour, and contain the user's UUID as `sub`, persisted `role`, `iat`, and `exp`. Passwords and password hashes are excluded from the token and response.

### Admin event creation

Send this body with `POST /api/events` and the token for an [application administrator](../README.md#provision-an-application-administrator).

```json
{
  "eventCode": " conf-2035 ",
  "name": "Craft Conference",
  "venue": "Auditorium",
  "category": "Technology",
  "dateTime": "2035-01-02T16:30:00+05:30",
  "price": "1250.50",
  "availableSeats": 120
}
```

A successful request returns HTTP `201` with the event:

```json
{
  "id": "e7051519-d36b-4d9f-b189-32d799005837",
  "eventCode": "CONF-2035",
  "name": "Craft Conference",
  "venue": "Auditorium",
  "category": "Technology",
  "dateTime": "2035-01-02T11:00:00.000Z",
  "price": "1250.50",
  "availableSeats": 120,
  "createdAt": "2026-12-11T10:00:00.000Z",
  "updatedAt": "2026-12-11T10:00:00.000Z"
}
```

Creation requires all seven request fields. Required text is trimmed, must be nonempty and rejects NUL characters. Event codes are uppercased after trimming. PostgreSQL enforces uniqueness, including concurrent inserts. Invalid input or a start at or before the current instant returns `400`. An existing normalized code returns `409`.

Prices are decimal strings in requests and responses. A request price has up to ten integer digits and up to two fractional digits in ordinary decimal notation, with no sign, exponent, or extra leading zeros. Zero is allowed. PostgreSQL stores the value using `DECIMAL(12,2)` and responses always display two decimal places. Inventory is a nonnegative PostgreSQL integer, including zero. The start time requires an ISO 8601 date-time with a timezone offset or `Z`. Responses serialize timestamps as UTC at millisecond precision. The ID and timestamps are system-managed.

### Upcoming events and search

Both endpoints require `Authorization: Bearer <JWT>` and accept USER and ADMIN accounts.

- `GET /api/events` lists upcoming events and accepts no query parameters.
- `GET /api/events/search` supports the optional query parameters below. Without filters it returns the same collection as the listing.

| Parameter | Matching rule |
| --- | --- |
| `name`, `venue`, `category` | Case-insensitive substring. Surrounding whitespace is trimmed. Percent, underscore, and backslash are literal characters. |
| `dateFrom`, `dateTo` | Inclusive event start bounds. Supply ISO 8601 date-times with `Z` or an explicit offset. |
| `minPrice`, `maxPrice` | Inclusive decimal bounds. Use the same nonnegative precision and scale as event creation. |

All supplied filters must match. Each parameter can appear once. Unknown, malformed, blank, invalid, and reversed filters return HTTP `400`. Percent-encode reserved query characters, including a positive timezone offset's plus sign.

Example requests:

```http
GET /api/events
GET /api/events/search?name=craft&minPrice=0&maxPrice=1250.50
```

Either can return `200` with an array containing the [example Event object](#admin-event-creation). Events must start strictly after the current instant. Sold-out events remain visible. Results are sorted by start time, then ascending ID. No matches returns `[]`.

### Admin event updates and deletion

Both endpoints require `Authorization: Bearer <ADMIN_JWT>` and a UUID event ID.

- `PUT /api/events/:id` replaces all seven editable fields. Send the same JSON shape as creation, including the event code. It returns `200` with the updated event in the creation response format. The existing ID and creation timestamp are preserved, and PostgreSQL stores the updated values. Retaining the event's normalized code is allowed. Another event's code returns `409`.
- `DELETE /api/events/:id` removes the event. It returns `204` with an empty body. The deleted event disappears from listing and search. Repeating the request returns `404`.

Both endpoints return `401` for missing or invalid authentication, `403` for a USER, `400` for an invalid ID, and `404` for a missing event. PUT returns `400` for an incomplete or invalid body, an invalid `If-Match` header, or rescheduling at or before the current instant. It returns `412` when a valid version is stale. Decimal strings, UTC serialization, and zero values follow the creation rules.

For example, send the creation JSON to `PUT /api/events/e7051519-d36b-4d9f-b189-32d799005837` with `"venue": "Main Auditorium"`. The `200` response is the same Event object with the new venue and an updated `updatedAt`. Send `DELETE /api/events/e7051519-d36b-4d9f-b189-32d799005837` without a body. A successful response is an empty `204`.

If any booking exists, including a cancelled booking, deletion returns `409`. PUT still requires all seven fields. Only name, venue, and category may change. Resend the normalized code, start instant, price, and current seat count unchanged. Descriptive corrections remain allowed after the event starts.

### Booking data and history

Bookings use UUID IDs and reference an existing user and event. Both foreign keys use `ON DELETE RESTRICT` so confirmed and cancelled bookings remain in history. Each foreign key is indexed together with `bookedAt` for chronological lookups. PostgreSQL supplies the booking timestamp and the initial `CONFIRMED` status. The other allowed status is `CANCELLED`.

Ticket quantity is a positive PostgreSQL integer. Total price is a nonnegative `DECIMAL(22,2)`, including zero for free events. The existing event price maximum of 9,999,999,999.99 multiplied by the maximum PostgreSQL integer ticket quantity of 2,147,483,647 is 21,474,836,469,978,525,163.53. The column can store that total exactly. Booking totals are calculated with decimal arithmetic configured for 22 significant digits. This storage calculation adds no per-booking business cap beyond the column types.

The four committed migrations create User, Event and Booking in dependency order, then add mutation receipts and the monotonic event-version trigger. Event indexes cover `(dateTime, id)` and price. The database enforces positive ticket quantities and nonnegative inventory and prices.

PostgreSQL 18 uses SQLSTATE `23001` for `RESTRICT` delete violations. During migration verification, Prisma 6.12.0 surfaced a direct blocked delete as an unknown request error. PostgreSQL preserved booking history. The event API returned `409` through its explicit booking-history check. [PostgreSQL 18 release notes](https://www.postgresql.org/docs/18/release-18.html)

### Booking tickets

`POST /api/events/:id/book` accepts a UUID event ID and a JSON body. Both USER and ADMIN accounts can book. Send a valid Bearer JWT. The server takes the purchaser from the token and rejects extra request fields. Tickets must be an integer from 1 through 2,147,483,647 and fit the remaining inventory.

For example, send `POST /api/events/e7051519-d36b-4d9f-b189-32d799005837/book` with `{"tickets":2}`. The `201` response is:

```json
{
  "id": "72d737c8-e7c8-4179-8843-b6ae0881afd3",
  "userId": "a11cfff3-98e0-48c7-bea2-fb04b9172c8e",
  "eventId": "e7051519-d36b-4d9f-b189-32d799005837",
  "ticketQuantity": 2,
  "totalPrice": "2501.00",
  "bookedAt": "2026-12-11T10:05:00.000Z",
  "status": "CONFIRMED"
}
```

The total is a fixed-scale decimal string and `bookedAt` is UTC.

Invalid credentials return `401`. Invalid IDs or request bodies return `400`. A missing event returns `404`. A started event or insufficient inventory returns `409`. An unexpected persistence failure returns a generic `500`.

### Transactions and concurrent event changes

Booking, cancellation, add-seats, event PUT, and event DELETE use a PostgreSQL Read Committed transaction and acquire `SELECT … FOR UPDATE` on the event row before reading its current state. Once a booking has the lock, it checks the start time and inventory again. Seat deduction and the confirmed booking with its exact price snapshot commit together. A failed insert rolls back the seat change.

A price or inventory update that commits before booking supplies the values used by the booking. If booking commits first, event PUT preserves protected fields and DELETE returns `409`. If deletion commits first, the waiting booking returns `404`. Integration tests hold an event lock from an independent connection and inspect PostgreSQL's wait queue before releasing it. This also tests a booking that reaches the exact start boundary while it waits.

### My Bookings

`GET /api/bookings/me` requires a valid Bearer JWT and supports both USER and ADMIN accounts. It returns only the account's own bookings, including CONFIRMED and CANCELLED bookings for both past and upcoming events. Results sort by `bookedAt` descending, then booking ID ascending. No bookings returns `200` with `[]`. Query parameters are rejected with `400`, and missing or invalid credentials return `401`.

```http
GET /api/bookings/me
Authorization: Bearer <JWT>
```

```json
[
  {
    "id": "72d737c8-e7c8-4179-8843-b6ae0881afd3",
    "ticketQuantity": 2,
    "totalPrice": "2501.00",
    "bookedAt": "2026-12-11T10:05:00.000Z",
    "status": "CONFIRMED",
    "event": {
      "id": "e7051519-d36b-4d9f-b189-32d799005837",
      "eventCode": "CONF-2035",
      "name": "Craft Conference",
      "venue": "Auditorium",
      "category": "Technology",
      "dateTime": "2035-01-02T11:00:00.000Z",
      "price": "1250.50"
    }
  }
]
```

`totalPrice` is the stored booking snapshot. `event.price` describes the current event record.

### Cancel a booking

`POST /api/bookings/:id/cancel` accepts a booking UUID and a valid Bearer JWT. Both USER and ADMIN accounts can cancel their own bookings. Omit the body or send an empty JSON object. Non-JSON bodies, malformed JSON, oversized JSON, and extra fields return HTTP `400`.

For example, send `POST /api/bookings/72d737c8-e7c8-4179-8843-b6ae0881afd3/cancel` with `{}`. Success returns `200` with the [example booking object](#booking-tickets) and `"status":"CANCELLED"`. The booking ID, owner, event, ticket quantity, price snapshot, and booking timestamp are preserved. The event gets back the original quantity of seats.

Invalid credentials return `401`. Invalid UUIDs or bodies return `400`. Missing and other accounts' bookings both return `404`. Already cancelled bookings, events at or after their start instant, and inventory overflow return `409`.

Cancellation takes the same event-row lock as purchases and admin event changes. It rereads the owner's booking and rechecks the event start under that lock. Status and restored seats commit together. An inventory overflow rolls back the status change.

### Admin seat management

`POST /api/events/:id/add-seats` requires a valid ADMIN Bearer JWT, an event UUID, and a JSON body. The only accepted field is a positive integer `seats` within PostgreSQL's integer range. For example, send `POST /api/events/e7051519-d36b-4d9f-b189-32d799005837/add-seats` with `{"seats":10}` when 120 seats are available. The `200` response uses the [example Event format](#admin-event-creation) with `"availableSeats":130` and an updated timestamp. It preserves the event's other business fields and all booking history.

Missing or invalid authentication returns `401`, a USER receives `403`, invalid IDs or bodies return `400`, and a missing event returns `404`. Events at or after their start and increases that would exceed the inventory capacity return `409` with no inventory change.

Seat addition takes the same event-row lock as booking, cancellation, PUT and DELETE. While holding the lock, it checks the event start and ensures available seats plus outstanding CONFIRMED tickets plus the requested increase fit within the PostgreSQL integer limit of 2,147,483,647. The confirmed quantity uses wide arithmetic and excludes CANCELLED bookings, whose seats were already restored. This reserve keeps enough space for otherwise eligible cancellations. The dedicated ADMIN endpoint can add inventory even after bookings exist. Event PUT retains its booking-history restrictions.

## Mutation reliability

- Admin edits send the event timestamp from the loaded representation as a quoted `If-Match` value. PostgreSQL advances `updatedAt` monotonically, including writes within one clock tick. A stale value returns `412` and the dashboard refreshes the list. Older clients can still submit without the header.
- Booking and add-seats accept an optional `Idempotency-Key` of up to 128 ASCII letters, digits, hyphens or underscores. The same authenticated user, operation, key and payload receive the original success status and body. Reusing the key for another payload returns `409`. The key receipt and the mutation commit together. Receipts are retained with the user's account.
- The browser times out requests after 10 seconds. It distinguishes an unconfirmed mutation outcome from a server rejection and never retries a write automatically. It retains unresolved booking and seat-increase keys in memory for the active sign-in session. Check server state before retrying after a reload or logout.

## Eventora browser sessions and event drafts

Eventora saves the signed-in user's JWT, ID, name, email and role in `sessionStorage` so a refresh can restore the session in the same tab. The token keeps its original one-hour expiration. Logout, expiry and a protected API response of `401` clear the saved session and event drafts. Passwords and sign-in or registration fields stay out of browser storage.

Scripts running on Eventora's origin can read `sessionStorage`, so an XSS flaw could expose a token or a draft. Tab-scoped storage limits ordinary persistence compared with `localStorage`. The backend still verifies the JWT and authorizes every protected request. [MDN on sessionStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage) · [OWASP HTML5 Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html#local-storage)

Create Event and each event's Edit form have separate drafts scoped to the signed-in user. Refresh restores the form fields without submitting them. Acknowledged success or explicit cancellation clears that draft. Validation failures and API errors keep it available. An edit draft keeps the original event version. If the event changed, Eventora blocks saving the restored draft and asks the admin to reopen the current event. The backend's `If-Match` check still protects against updates made after the form opens. When browser storage is unavailable, the current page remains usable.
