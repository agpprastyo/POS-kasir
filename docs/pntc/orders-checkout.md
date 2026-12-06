# PNTC: Orders & Checkout (Cash, Static QRIS, Midtrans)

Covers cart operations, cash payments, static QRIS, optional Midtrans dynamic QRIS, and idempotency.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| ORD-P01 | Positive | Cash checkout with sufficient amount | Add items, open payment dialog, select `Cash`, enter `>= total`, submit | `POST /orders` includes `x-idempotency-key`, `payManual` succeeds, cart clears, change is displayed |
| ORD-P02 | Positive | Static QRIS checkout | Select `QRIS` (static), confirm payment manually | Order marked paid, cart clears |
| ORD-P03 | Positive | Dynamic QRIS (Midtrans, optional) | Select `QRIS` (dynamic) when Midtrans is configured | Generates QR code and polls/receives webhook settlement |
| ORD-P04 | Positive | Transactions history reads Worker response shape | Open `/id/transactions` (tab Riwayat) after at least one paid order; `GET /api/v1/orders` returns flat `data: [...]` | Paid orders listed (status filter applied client-side) |
| ORD-N01 | Negative | Insufficient cash payment | Enter cash `< total` and submit | Payment rejected with validation error; order remains unpaid |
| ORD-N02 | Negative | Duplicate order with same idempotency key | Replay `POST /orders` with identical `x-idempotency-key` | Server prevents duplicate order creation. Key is claimed atomically in D1 (`idempotency_keys`, unique per user + route + key): concurrent duplicates wait for the first request and get its stored response (same order id, stock deducted once), or `409 Request in progress` after ~5s. Replays after completion return the stored response; non-2xx responses are not stored, so the key can be retried. Also applies to `POST /orders/:id/pay/manual` |
| ORD-N03 | Negative | Empty cart checkout | Attempt checkout with 0 items | `Bayar` button is disabled; API rejects empty items with `400` |
| ORD-N04 | Negative | No orders match the tab filter | `GET /api/v1/orders` returns `data: []` or no `paid` rows | Empty table, no crash |
| ORD-N05 | Negative | Final-status order (`refunded`, `paid`, `cancelled`) | Open `/id/transactions` (tab Semua) with a `refunded` order | Status labelled `Dikembalikan`; no `Bayar` button or `BELUM BAYAR` badge; status select disabled; `served` is not offered |
| ORD-N06 | Negative | Promotion without start/end dates | `GET /promotions` returns `startDate: null, endDate: null`; open `/id/promotions` and edit it | Period shows `- - -`; edit dialog defaults dates to today; no `RangeError` |
