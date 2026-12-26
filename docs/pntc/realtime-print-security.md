# PNTC: WebSocket (`OrderSyncDO`), `print-data` & Rate Limiting / Security

Covers real-time order synchronization, ESC/POS receipt generation, rate limiting, and CORS/security controls.

## WebSocket (`OrderSyncDO`)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| WS-P01 | Positive | Real-time order sync across clients | Connect two authenticated POS clients to `OrderSyncDO`; create/pay order on client A | Client B receives real-time order update event (Vitest `order-sync-do.test.ts`: two real WebSocket clients get the welcome message and the `order:created` broadcast, `count` is `2`; an order created via `POST /orders` is pushed to a connected client; `ping` answers `pong`) |
| WS-N01 | Negative | Unauthenticated WebSocket upgrade | Attempt WebSocket handshake without valid session/token | Connection rejected (`401`/`403`); Vitest: `401` with `Upgrade: websocket` and no session, `426` when authenticated without `Upgrade` |
| WS-P02 | Positive | Order queries poll via HTTP instead of WebSocket (#672) | Dashboard mounted with `GET /orders` or `/orders/:id` | Queries poll every 15s (`refetchInterval`), pause when hidden (`refetchIntervalInBackground: false`) or offline, and keep `refetchOnWindowFocus: true`; covered by `web/src/lib/api/query/orders.test.tsx` |
| WS-P03 | Positive | Order events refresh the UI | DO emits `order:created`/`updated`/`paid`/`cancelled`/`refunded`/`status_changed` | Web invalidates `["orders"]` queries; covered by `web/src/lib/ws-events.test.ts` |
| WS-P04 | Positive | Request without workspace header uses the legacy room (#530) | Open the websocket as a `default` user with no `X-Workspace-Id`; broadcast to `default-store` and to another workspace's room | Only the `default-store` socket receives the event; the other room reaches nobody |
| WS-N03 | Negative | Room name always derived from the workspace (#530) | Scan `api/src` for `ORDER_SYNC_DO` lookups | Every `getByName`/`idFromName` argument is `orderSyncName(...)` |
| WS-N02 | Negative | Realtime unreachable in web | WS connection fails repeatedly (e.g. `401`, API down) | UI keeps working; reconnect uses exponential backoff and stops after 6 attempts; at most one `[WebSocket]` app warning (native browser connection errors cannot be suppressed); no reconnect on auth close codes (`1008`/`4401`/`4403`); backoff resets only after a connection stays open 5s. Known limit: handshake `401` is not visible to browsers, so it retries up to the cap; no retry after giving up until reload |

## `print-data` (`GET /api/v1/orders/:id/print-data`)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| PRN-P01 | Positive | Fetch ESC/POS print payload | `GET /api/v1/orders/:id/print-data` as `admin`/`manager`/`cashier` for valid order | Returns `200 OK` with base64-encoded ESC/POS receipt commands |
| PRN-N01 | Negative | Unauthenticated `print-data` request | `GET /api/v1/orders/:id/print-data` without session | Rejected with `401 Unauthorized` |
| PRN-N02 | Negative | Non-existent or invalid order ID | `GET /api/v1/orders/invalid-id/print-data` | Rejected with `400 Bad Request` or `404 Not Found` |

## Rate Limiting & Security

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| SEC-P01 | Positive | Normal request rate within quota | Standard POS/API usage | Requests succeed without `429` |
| SEC-N01 | Negative | Excessive login/API requests | Burst requests exceeding rate-limit threshold | Returns `429 Too Many Requests` with `Retry-After` header |
| SEC-N02 | Negative | Disallowed CORS origin | Request from untrusted `Origin` header | CORS headers withheld / browser blocks response |
| SEC-N03 | Negative | Rate limiter is mounted on the API | A real `/api/v1/*` request through `worker.fetch` while `RATE_LIMITER` denies (#424) | `429` with the limiter keyed by `CF-Connecting-IP`; guards the `app.use("/api/*", rateLimit)` line in `index.ts` |
