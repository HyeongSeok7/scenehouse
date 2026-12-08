# Scene House HTTP API

The browser uses same-origin `/api/**`. Request and reply bodies are JSON. Dates are ISO 8601 with an offset. Prices are integer KRW. IDs are numeric except bookings and waitlist entries, which are strings. Lists are plain arrays unless stated. Errors use `{code, message}` with a short Korean message. Public catalog read endpoints are anonymous.

## Shared types

- `User`: `{id, name, email, role: "PATRON" | "OPERATOR"}`.
- `Show`: `{id, slug, title, genre, subtitle, description, durationMinutes, ageLabel, image, price, sessions: ShowSession[]}`. `image` is a relative local path `/art/<slug>.webp`. `genre` is `연극`, `무용`, `음악` or `퍼포먼스`. Featured slugs in order are `last-signal` (마지막 신호), `blue-hour` (블루 아워), `moon-letters` (달에게 쓰는 편지), `late-jazz` (늦은 밤의 재즈), `quiet-room` (고요한 방), `silver-night` (은빛의 밤).
- `ShowSession`: `{id, startsAt, price, availableSeats, capacity, status: "OPEN" | "CLOSED" | "CANCELLED"}`. Sold out means `OPEN` with 0 available.
- `Seat`: `{id, label, row, number, status: "AVAILABLE" | "BOOKED" | "HELD"}`. Seat IDs may be labels. `id` and `label` are strings. Availability replies are `{session: ShowSession, seats: Seat[]}`.
- `Booking`: `{id, code, showTitle, showSlug, sessionId, startsAt, seats: string[], totalPrice, status: "CONFIRMED" | "CANCELLED" | "CHECKED_IN", createdAt}`. Payment is onsite.
- `WaitlistEntry`: `{id, showTitle, showSlug, sessionId, startsAt, status: "WAITING" | "OFFERED" | "CLAIMED" | "CANCELLED" | "EXPIRED", position, seat, offerExpiresAt}`. `seat` and `offerExpiresAt` are nullable. One seat per waitlist entry.

## Customer routes

| Method and path | Payload and reply |
| --- | --- |
| `GET /api/shows` | `Show[]`, optional `q`, `genre` if supported |
| `GET /api/shows/{slug}` | `Show` |
| `GET /api/sessions/{id}/seats` | Availability reply |
| `GET /api/auth/session` | `{user: User \| null, csrfToken, demoEnabled: boolean, demoOperatorEnabled: boolean}`. No cache. |
| `POST /api/auth/register` | `{name,email,password}` signs in and returns session reply |
| `POST /api/auth/login` | `{email,password}` returns session reply |
| `POST /api/auth/demo` | `{role: "PATRON" \| "OPERATOR"}` returns session reply. Production demo operator disabled by default. |
| `POST /api/auth/logout` | `{}` optional. 204. |
| `GET /api/bookings` | Current user's `Booking[]` |
| `POST /api/bookings` | `{sessionId, seatIds: string[]}` plus `Idempotency-Key` header; returns `Booking`, 409 for sold/changed inventory |
| `POST /api/bookings/{id}/cancel` | `{}` optional; returns updated `Booking` |
| `GET /api/waitlist` | Current user's `WaitlistEntry[]` |
| `POST /api/waitlist` | `{sessionId}` returns `WaitlistEntry` |
| `POST /api/waitlist/{id}/claim` | `{}` optional; returns resulting `Booking` |
| `POST /api/waitlist/{id}/cancel` | `{}` optional; returns updated `WaitlistEntry` |

Include `X-CSRF-Token` as returned from session on all writes. Fetch current session or use returned replacement token after authentication. Include browser credentials. Staff can sign in with the same form.

## Operator routes

| Method and path | Payload and reply |
| --- | --- |
| `GET /api/operator/overview` | `{showCount, sessionCount, confirmedCount, checkedInCount, cancelledCount, waitingCount}` |
| `GET /api/operator/bookings` | `(Booking & {patronName, patronEmail})[]`; optional `q`, `status`, `sessionId`. Recent first with a bounded response. |
| `GET /api/operator/bookings/by-code/{code}` | `Booking & {patronName, patronEmail}` found by exact booking code or 404 |
| `POST /api/operator/check-in` | `{code}` returns `Booking`; code matches a selected reservation |
| `GET /api/operator/audit` | `{id, action, detail, actor, createdAt}[]`; recent first |
| `POST /api/operator/shows` | `{slug, title, subtitle, genre, description, durationMinutes, ageLabel, image, price}` returns `Show`. Only known local art paths or local fallback. |
| `PATCH /api/operator/shows/{id}` | Same fields (wholly supplied, slug fixed if already created), returns `Show` |
| `POST /api/operator/sessions` | `{showId, startsAt, price}` returns `ShowSession`. All sessions share one venue seat layout. |
| `PATCH /api/operator/sessions/{id}` | `{status: "OPEN" \| "CLOSED" \| "CANCELLED"}` returns `ShowSession`. Closing pauses new bookings. |

Use this contract for implementation; if changing any details, update all teams explicitly.
