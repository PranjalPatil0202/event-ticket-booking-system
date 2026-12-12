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

## Rules for later Event Management prompts

- An event that has reached its start time is ineligible for booking.
- `PUT` will require every editable field. The event code will be editable and subject to the same normalization and uniqueness rules as creation. Rescheduling will require a strictly future start.
- Booking-dependent update and deletion rules are deferred to the Booking feature. Event deletion must preserve booking history and avoid cascade deletion.

The `20261211010000_create_event` migration adds the Event table, its constraints, and indexes on start time with ID and on price.
