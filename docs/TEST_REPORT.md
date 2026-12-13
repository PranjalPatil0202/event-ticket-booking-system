# Eventora test report

## Verified baseline

The application source for this report is commit 200, [`0a3d399af49bfd8db4a9cb30cc47ae8c47fd6d55`](https://github.com/PranjalPatil0202/event-ticket-booking-system/commit/0a3d399af49bfd8db4a9cb30cc47ae8c47fd6d55). [GitHub Actions run 49123866861](https://github.com/PranjalPatil0202/event-ticket-booking-system/actions/runs/49123866861) completed successfully. Both jobs passed their tests, typechecks and production builds. The backend job prepared an isolated PostgreSQL database.

| Successful coverage run | Files | Passed | Failed | Duration | Statements | Branches | Functions | Lines |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Backend, fresh checkout, PostgreSQL 18.3 | 12 | 220 | 0 | 30.49 s | 92.32% | 86.64% | 97.93% | 93.54% |
| Frontend, same source revision, standalone one-worker rerun | 7 | 129 | 0 | 86.20 s | 92.84% | 87.99% | 90.47% | 94.71% |
| **Total** | **19** | **349** | **0** | | | | | |

The initial frontend coverage attempt ran concurrently with backend coverage. It reported 123 passes and six failures, including Testing Library element waits and a test timeout. The standalone rerun passed all 129 using `npm.cmd test -- --coverage --maxWorkers=1`. The cause of the initial failures was not independently established. No application or test source was changed between runs.

Backend coverage used `npm.cmd run test:coverage`. Some startup checks run in child processes outside the V8 instrumentation, which leaves `server.ts` uncovered in the aggregate. The frontend percentages come from the successful standalone rerun.

## Fresh checkout setup

The verification cloned commit 200 into a scratch checkout and initialized a separate local PostgreSQL 18.3 instance. Both `npm ci` installs passed on Node.js 22.21.1 and npm 10.9.4. Local templates used separate database roles, database passwords and JWT secrets. Prisma Client 6.12.0 generated successfully and all four migrations applied to both temporary databases.

Vite and the Express entry point started on temporary ports. The Express entry point ran through tsx without the watch wrapper. Vite forwarded API health successfully once Express was listening. A disposable attendee registered and signed in as `USER`. Updating that exact UUID and email in the temporary development database allowed a new login as `ADMIN` and successful event creation through the proxy. The replay used scripted credentials in place of interactive `\password` prompts. It did not replay the browser form as part of local setup. The production browser run exercised attendee forms separately.

The test database contained **zero users, zero events and zero bookings** after the suites. The temporary instance and checkout were removed. Existing development and production databases were outside this replay.

## Business-rule coverage

| Area | Representative coverage |
| --- | --- |
| Accounts and authorization | Registration normalization, duplicate email, safe response fields, rejected role injection and NUL input. Valid and invalid logins, one-hour JWTs, expired and invalid tokens, role checks, auth rate limits and parser errors. |
| Event catalogue | Admin authorization, strict create/update validation, normalized unique codes, zero values, decimal precision, future start times and booked-event restrictions. Event search checks literal wildcards, inclusive range bounds and upcoming-only sorting. |
| Bookings and cancellation | Ticket bounds, exact stored total, sold-out and started-event rejection, owner-scoped history, cancellation eligibility, seat restoration and protection against repeated cancellation. |
| Admin inventory | Positive seat increments, future-only additions, integer overflow and capacity reserved for outstanding confirmed tickets. |
| Frontend behavior | Role-specific routing, session and draft restoration, custom category entry, event filters, local and UTC date handling, exact pricing, submit guards, mutation recovery, keyboard focus and accessible form interactions. |

Representative source files include [registration tests](../backend/tests/register.test.ts), [event discovery tests](../backend/tests/event-discovery.test.ts), [booking tests](../backend/tests/booking.test.ts), [full-stack regressions](../backend/tests/full-stack-regressions.test.ts) and [dashboard tests](../frontend/src/pages/dashboard.test.tsx).

## Concurrency and rollback

The database integration tests use independent connections and observe row-lock waits for controlled interleavings. Coverage includes competition for the last seat, batches above and below capacity, and event-start checks after a waiting request acquires the lock. A failed booking insert leaves inventory unchanged. Concurrent cancellations restore seats once. Concurrent event updates, deletion, booking, cancellation and seat additions preserve the serialized result, booking history and the inventory invariant.

The mutation regressions verify stale `If-Match` rejection, concurrent booking receipt replay, conflict on key reuse with a changed payload, and rollback. Frontend regressions cover timeout feedback and safe retry behavior. These cases ran within the current suites. No additional repeated concurrency run was taken during this documentation replay.

## Live production verification

The 13 December 2026 browser smoke test used the deployed [Vercel frontend](https://eventora-beta-indol.vercel.app/) and [Render backend](https://eventora-backend-qqav.onrender.com/api/health).

| Verified | Evidence |
| --- | --- |
| SPA loading and deep links | Welcome, attendee login, admin sign-in and a protected bookings deep link rendered. Signed-out navigation to bookings redirected to login. |
| API proxy and authentication | Vercel health returned `200 {"status":"ok"}`. Unauthenticated event listing returned `401` with `WWW-Authenticate: Bearer`. Authenticated listing returned `200`, and an attendee's admin edit returned `403`. |
| Attendee journey | Browser registration returned `201`, login returned `200`, refresh retained the authorized Explore page, logout cleared the session and My Bookings returned an empty history. Name, UTC date and decimal price filters reached live search and reset restored the unfiltered list. |
| Header forwarding | A malformed `Idempotency-Key` returned `400` with the Express header validation message. A valid key sent to a nonexistent event returned `404`. |
| Responsive UI and console | At 1440 px and 390 px, the tested screens fit the viewport. Keyboard focus reached the skip link and mobile menu. No uncaught JavaScript exceptions or application console errors occurred. The negative API probes produced their expected HTTP error entries. |

There was no dedicated production ADMIN account or event fixture. Admin creation, editing, deletion and seat additions, successful booking and cancellation, successful idempotency replay, and `If-Match` forwarding remain pending in production. The smoke test registered one dedicated attendee and changed no events or bookings. Warm health requests completed in about 437 ms through Vercel and 1.35 s directly on Render. No cold-start timing was taken.

The four [README captures](../README.md#screenshots) are from the production browser session. The original Incubyte brief was unavailable for an independent assessment compliance review.
