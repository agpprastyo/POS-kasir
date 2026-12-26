# PNTC: Order Polling, `print-data` & Rate Limiting / Security

Covers order synchronization (HTTP polling), ESC/POS receipt generation, rate limiting, and CORS/security controls.

## Order Polling

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| WS-P02 | Positive | Order queries poll via HTTP instead of WebSocket (#672) | Dashboard mounted with `GET /orders` or `/orders/:id` | Queries poll every 15s (`refetchInterval`), pause when hidden (`refetchIntervalInBackground: false`) or offline, and keep `refetchOnWindowFocus: true`; covered by `web/src/lib/api/query/orders.test.tsx` |
| WS-P03 | Positive | Order events refresh the UI | Legacy event mapper receives `order:created`/`updated`/`paid`/`cancelled`/`refunded`/`status_changed` | Maps to `["orders"]` query key; covered by `web/src/lib/ws-events.test.ts` |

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
