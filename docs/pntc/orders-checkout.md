# PNTC: Orders & Checkout (Cash, Static QRIS, Midtrans)

Covers cart operations, cash payments, static QRIS, optional Midtrans dynamic QRIS, and idempotency.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| ORD-P01 | Positive | Cash checkout with sufficient amount | Add items, open payment dialog, select `Cash`, enter `>= total`, submit | `POST /orders` includes `x-idempotency-key`, `payManual` succeeds, cart clears, change is displayed |
| ORD-P02 | Positive | Static QRIS checkout | Select `QRIS` (static), confirm payment manually | Order marked paid, cart clears |
| ORD-P03 | Positive | Dynamic QRIS (Midtrans, optional) | Select `QRIS` (dynamic) when Midtrans is configured | Generates QR code and polls/receives webhook settlement |
| ORD-N01 | Negative | Insufficient cash payment | Enter cash `< total` and submit | Payment rejected with validation error; order remains unpaid |
| ORD-N02 | Negative | Duplicate order with same idempotency key | Replay `POST /orders` with identical `x-idempotency-key` | Server prevents duplicate order creation |
| ORD-N03 | Negative | Empty cart checkout | Attempt checkout with 0 items | `Bayar` button is disabled; API rejects empty items with `400` |
