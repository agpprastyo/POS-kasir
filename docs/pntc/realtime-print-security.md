# PNTC: WebSocket (`OrderSyncDO`), `print-data` & Rate Limiting / Security

Covers real-time order synchronization, ESC/POS receipt generation, rate limiting, and CORS/security controls.

## WebSocket (`OrderSyncDO`)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| WS-P01 | Positive | Real-time order sync across clients | Connect two authenticated POS clients to `OrderSyncDO`; create/pay order on client A | Client B receives real-time order update event |
| WS-N01 | Negative | Unauthenticated WebSocket upgrade | Attempt WebSocket handshake without valid session/token | Connection rejected (`401`/`403`) |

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
