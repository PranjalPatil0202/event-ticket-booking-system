# Event Ticket Booking System

## Admin event creation

`POST /api/events` accepts a JSON body and requires an `Authorization: Bearer <ADMIN_JWT>` header. Obtain the token via `POST /api/auth/login` using an existing administrator account.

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

| Status | Meaning |
| --- | --- |
| `400` | The JSON body is invalid, has unsupported fields, or schedules the event at or before the current instant |
| `401` | Authentication is required or the supplied token is invalid |
| `403` | The authenticated account lacks the ADMIN role |
| `409` | The normalized event code already exists |
| `500` | An unexpected server error occurred |

Creation requires all seven request fields. Required text is trimmed and must be nonempty. Event codes are uppercased after trimming. PostgreSQL enforces uniqueness, including concurrent inserts. Invalid input and conflict responses contain an `error` message.

Prices are decimal strings in requests and responses. A request price has up to ten integer digits and up to two fractional digits in ordinary decimal notation, with no sign, exponent, or extra leading zeros. Zero is allowed. PostgreSQL stores the value using `DECIMAL(12,2)` and responses always display two decimal places. Inventory is a nonnegative PostgreSQL integer, including zero. The start time requires an ISO 8601 date-time with a timezone offset or `Z`. Responses serialize timestamps as UTC at millisecond precision. The ID and timestamps are system-managed.

## Upcoming events and search

Both endpoints require `Authorization: Bearer <JWT>` and accept USER and ADMIN accounts.

- `GET /api/events` lists upcoming events and accepts no query parameters.
- `GET /api/events/search` supports the optional query parameters below. Without filters it returns the same collection as the listing.

| Parameter | Matching rule |
| --- | --- |
| `name`, `venue`, `category` | Case-insensitive substring. Surrounding whitespace is trimmed. Percent, underscore, and backslash are literal characters. |
| `dateFrom`, `dateTo` | Inclusive event start bounds. Supply ISO 8601 date-times with `Z` or an explicit offset. |
| `minPrice`, `maxPrice` | Inclusive decimal bounds. Use the same nonnegative precision and scale as event creation. |

All supplied filters must match. Each parameter can appear once. Unknown, malformed, blank, invalid, and reversed filters return HTTP `400`. Percent-encode reserved query characters, including a positive timezone offset's plus sign.

For example, `GET /api/events/search?name=craft&minPrice=0&maxPrice=1250.50` returns HTTP `200` with an array of event objects in the same format as creation. Events must start strictly after the current instant. Sold-out events remain visible. Results are sorted by start time, then ascending ID. No matches returns `[]`.

## Admin event updates and deletion

Both endpoints require `Authorization: Bearer <ADMIN_JWT>` and a UUID event ID.

- `PUT /api/events/:id` replaces all seven editable fields. Send the same JSON shape as creation, including the event code. It returns `200` with the updated event in the creation response format. The existing ID and creation timestamp are preserved, and PostgreSQL stores the updated values. Retaining the event's normalized code is allowed. Another event's code returns `409`.
- `DELETE /api/events/:id` removes the event. It returns `204` with an empty body. The deleted event disappears from listing and search. Repeating the request returns `404`.

Both endpoints return `401` for missing or invalid authentication, `403` for a USER, `400` for an invalid ID, and `404` for a missing event. PUT also returns `400` for incomplete or invalid bodies, including system-managed fields or starts at or before the current instant. Decimal strings, UTC serialization, and zero values follow the creation rules.

## Rules for later Event Management prompts

- An event that has reached its start time is ineligible for booking.
- Booking history limits event updates and deletion as described below.

The `20261211010000_create_event` migration adds the Event table, its constraints, and indexes on start time with ID and on price.

## Booking database foundation

Bookings use UUID IDs and reference an existing user and event. Both foreign keys use `ON DELETE RESTRICT` so confirmed and cancelled bookings remain in history. Each foreign key is indexed together with `bookedAt` for chronological lookups. PostgreSQL supplies the booking timestamp and the initial `CONFIRMED` status. The other allowed status is `CANCELLED`.

Ticket quantity is a positive PostgreSQL integer. Total price is a nonnegative `DECIMAL(22,2)`, including zero for free events. The existing event price maximum of 9,999,999,999.99 multiplied by the maximum PostgreSQL integer ticket quantity of 2,147,483,647 is 21,474,836,469,978,525,163.53. The column can store that total exactly. Booking totals are calculated with decimal arithmetic configured for 22 significant digits. This storage calculation adds no per-booking business cap beyond the column types.

This migration adds the booking model and constraints.

## Booking tickets

`POST /api/events/:id/book` accepts a UUID event ID and the JSON body `{"tickets": 2}`. Both USER and ADMIN accounts can book. Send a valid Bearer JWT. The server takes the purchaser from the token and rejects extra request fields. Tickets must be an integer from 1 through 2,147,483,647 and fit the remaining inventory.

A successful request returns HTTP `201` with `id`, `userId`, `eventId`, `ticketQuantity`, `status` (initially `CONFIRMED`), `totalPrice` (a fixed-scale decimal string), and `bookedAt` (UTC). A transaction checks the current start time and inventory, deducts seats, and stores the price total. If either write fails, both are rolled back.

Invalid credentials return `401`. Invalid IDs or request bodies return `400`. A missing event returns `404`. A started event or insufficient inventory returns `409`. An unexpected persistence failure returns a generic `500`.

Once any booking exists, including a cancelled booking, event deletion returns `409`. Event PUT still requires all seven fields. Only name, venue, and category may change. Resend the normalized code, start instant, price, and current seat count unchanged. Descriptive corrections are allowed after the event starts. Booking, PUT, and DELETE lock the same event row to serialize their changes.

### Concurrent booking and event changes

Booking, cancellation, event PUT, and event DELETE use a PostgreSQL Read Committed transaction and acquire `SELECT … FOR UPDATE` on the event row before reading its current state. Once a booking has the lock, it checks the start time and inventory again. Seat deduction and the confirmed booking with its exact price snapshot commit together. A failed insert rolls back the seat change.

A price or inventory update that commits before booking supplies the values used by the booking. If booking commits first, event PUT preserves protected fields and DELETE returns `409`. If deletion commits first, the waiting booking returns `404`. Integration tests hold an event lock from an independent connection and inspect PostgreSQL's wait queue before releasing it. This also tests a booking that reaches the exact start boundary while it waits.

## My Bookings

`GET /api/bookings/me` requires a valid Bearer JWT and supports both USER and ADMIN accounts. It returns only the account's own bookings, including CONFIRMED and CANCELLED bookings for both past and upcoming events. Results sort by `bookedAt` descending, then booking ID ascending. No bookings returns `200` with `[]`. Query parameters are rejected with `400`, and missing or invalid credentials return `401`.

Each row includes `id`, `ticketQuantity`, `totalPrice`, `bookedAt`, `status`, and an `event` object with `id`, `eventCode`, `name`, `venue`, `category`, `dateTime`, and `price`. Dates are UTC strings. Prices are fixed-scale decimal strings. `totalPrice` is the stored booking snapshot. `event.price` describes the current event record.

## Cancel a booking

`POST /api/bookings/:id/cancel` accepts a booking UUID and a valid Bearer JWT. Both USER and ADMIN accounts can cancel their own bookings. Omit the body or send an empty JSON object. Non-JSON bodies, malformed JSON, oversized JSON, and extra fields return HTTP `400`.

Success returns `200` with the booking in the same format as ticket purchase, with status `CANCELLED`. The booking ID, owner, event, ticket quantity, price snapshot, and booking timestamp are preserved. The event gets back the original quantity of seats.

Invalid credentials return `401`. Invalid UUIDs or bodies return `400`. Missing and other accounts' bookings both return `404`. Already cancelled bookings, events at or after their start instant, and inventory overflow return `409`.

Cancellation takes the same event-row lock as purchases and admin event changes. It rereads the owner's booking and rechecks the event start under that lock. Status and restored seats commit together. An inventory overflow rolls back the status change.

## Admin seat management

`POST /api/events/:id/add-seats` requires a valid ADMIN Bearer JWT, an event UUID, and a JSON body such as `{"seats": 10}`. The only accepted field is a positive integer `seats` within PostgreSQL's integer range. Success returns `200` with the updated event in the standard event format. It preserves the event's other business fields and all booking history. The normal event `updatedAt` timestamp reflects the change.

Missing or invalid authentication returns `401`, a USER receives `403`, invalid IDs or bodies return `400`, and a missing event returns `404`. Events at or after their start and increases that would overflow the integer column return `409` with no inventory change.

Seat addition takes the same event-row lock as booking, cancellation, PUT and DELETE. It checks the event start after taking the lock and uses a bounded database increment. The dedicated ADMIN endpoint can add inventory even after bookings exist. Event PUT retains its booking-history restrictions.
