# PNTC (Positive & Negative Test Cases) — Staging

This document defines the comprehensive Positive & Negative Test Cases (PNTC) for **POS-kasir** on the staging environment, along with live staging verification results and local Playwright E2E test results.

---

## 1. Live Staging Verification

### A. Headless Connectivity (`curl -sSI --max-time 10`)

When accessed headless without a Cloudflare Access session or service token, all three staging endpoints return `302 Found` redirecting to Cloudflare Access login (`www-authenticate: Cloudflare-Access`):

| Endpoint | HTTP Status | Observation |
| --- | --- | --- |
| `https://staging-kasir.agprastyo.com` | `302 Found` | Redirects to `https://agprastyo.cloudflareaccess.com/cdn-cgi/access/login/staging-kasir.agprastyo.com?...` |
| `https://staging-app-kasir.agprastyo.com` | `302 Found` | Redirects to `https://agprastyo.cloudflareaccess.com/cdn-cgi/access/login/staging-app-kasir.agprastyo.com?...` |
| `https://staging-api-kasir.agprastyo.com/healthz` | `302 Found` | Redirects to `https://agprastyo.cloudflareaccess.com/cdn-cgi/access/login/staging-api-kasir.agprastyo.com?...` |

### B. Authenticated Browser Verification (Orca Browser Tabs)

Verified directly in authenticated Orca browser tabs:

| URL | Status | Observation |
| --- | --- | --- |
| `https://staging-kasir.agprastyo.com/` | **OK** | Landing page renders (`POS Kasir — Sistem Kasir Modern UMKM di Cloudflare Edge`). |
| `https://staging-api-kasir.agprastyo.com/healthz` | **OK** | Returns `{"success":true,"message":"Healthy","data":{"status":"ok","timestamp":"2026-12-06T07:29:18.511Z"}}`. |
| `https://staging-app-kasir.agprastyo.com/id/login` | **Issue Found (`405`)** | Login page renders with demo credentials (`admin@example.com` / `passwordrahasia`), but submitting the form returns `Request failed with status code 405` ("Terjadi kesalahan yang tidak terduga. Silakan coba lagi nanti."). |

---

## 2. Automated Playwright E2E Results (`web/tests/e2e`)

Executed via `cd web && bun run build && bun run test:e2e` against local `vite preview --port 4173` with `mockApi`:

- **Result:** `13 passed (5.6s)`
- `auth.spec.ts` (6/6 passed): unauthenticated redirect, invalid email validation, wrong credentials error, `admin` & `cashier` RBAC menu visibility, sign-out.
- `checkout.spec.ts` (6/6 passed): cart add/remove/totals, out-of-stock product disabled, cash payment with `x-idempotency-key` and change calculation, insufficient cash rejection, dynamic QRIS (Midtrans), static QRIS manual confirmation.
- `smoke.spec.ts` (1/1 passed): root/login page renders.

---

## 3. Positive & Negative Test Cases (PNTC)

### A. Auth & RBAC (`admin`, `manager`, `cashier`)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| AUTH-P01 | Positive | Sign in as `admin` | Valid `admin` email & password on `/id/login` | Redirects to `/id`; `Laporan` and management menus are visible |
| AUTH-P02 | Positive | Sign in as `manager` | Valid `manager` email & password on `/id/login` | Redirects to `/id`; manager-permitted routes/menus are accessible |
| AUTH-P03 | Positive | Sign in as `cashier` | Valid `cashier` email & password on `/id/login` | Redirects to `/id`; `Kasir` menu is visible, `Laporan` is hidden |
| AUTH-P04 | Positive | Sign out | Click `Logout` / `Keluar` while authenticated | Session is invalidated; redirects to `/id/login` |
| AUTH-N01 | Negative | Unauthenticated route access | Navigate to `/id/order` without a session | Redirects to `/id/login` |
| AUTH-N02 | Negative | Invalid email format | Enter `"not-an-email"` in `#email` | `Masuk` button remains disabled |
| AUTH-N03 | Negative | Wrong credentials | Valid email + wrong password | Displays `Invalid email or password`; stays on `/id/login` |
| AUTH-N04 | Negative | `cashier` accesses `admin`-only API | `cashier` calls admin/report/user management endpoint | Rejected with `403 Forbidden` |

### B. Products & Categories

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| PROD-P01 | Positive | List active products & categories | Open `/id/order` as `cashier` or `admin` | Active products and categories render with prices and stock |
| PROD-P02 | Positive | Create/update product & category | `admin` or `manager` submits valid product/category payload | Returns `201`/`200`; item appears in catalog |
| PROD-N01 | Negative | `cashier` creates/deletes product | `cashier` sends `POST`/`DELETE` to products endpoint | Rejected with `403 Forbidden` |
| PROD-N02 | Negative | Invalid product payload | Negative price or missing required name/category | Rejected with `400 Bad Request` |

### C. Stock / Inventory (Atomic Oversell Prevention)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| STK-P01 | Positive | Stock decrements on completed order | Checkout 2 units of product with stock `10` | Order succeeds; product stock atomically becomes `8` |
| STK-N01 | Negative | Out-of-stock product in POS UI | Click product with stock `0` (e.g. `Roti Bakar`) | Card is `cursor-not-allowed`; item is not added to cart |
| STK-N02 | Negative | Concurrent checkout exceeds stock | Two concurrent `POST /orders` requests each requesting `2` units when stock is `2` | Exactly one request succeeds; the second fails with `409 Conflict` / insufficient stock (no negative stock) |

### D. Orders & Checkout (Cash, Static QRIS, Midtrans Optional)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| ORD-P01 | Positive | Cash checkout with sufficient amount | Add items, open payment dialog, select `Cash`, enter `>= total`, submit | `POST /orders` includes `x-idempotency-key`, `payManual` succeeds, cart clears, change is displayed |
| ORD-P02 | Positive | Static QRIS checkout | Select `QRIS` (static), confirm payment manually | Order marked paid, cart clears |
| ORD-P03 | Positive | Dynamic QRIS (Midtrans, optional) | Select `QRIS` (dynamic) when Midtrans is configured | Generates QR code and polls/receives webhook settlement |
| ORD-N01 | Negative | Insufficient cash payment | Enter cash `< total` and submit | Payment rejected with validation error; order remains unpaid |
| ORD-N02 | Negative | Duplicate order with same idempotency key | Replay `POST /orders` with identical `x-idempotency-key` | Server prevents duplicate order creation |
| ORD-N03 | Negative | Empty cart checkout | Attempt checkout with 0 items | `Bayar` button is disabled; API rejects empty items with `400` |

### E. Shifts & Cron

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| SHF-P01 | Positive | Open and close shift | Cashier opens shift with starting cash, processes orders, closes shift | Shift summary records expected vs actual cash and variance |
| SHF-P02 | Positive | Scheduled cron job execution | Trigger/wait for scheduled cron (e.g. expired pending order cleanup) | Stale pending orders are expired/cleaned up without errors |
| SHF-N01 | Negative | Open second active shift | Cashier attempts to open a new shift while one is already open | Rejected with `409 Conflict` / `400 Bad Request` |

### F. Reports

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| RPT-P01 | Positive | View sales & revenue report | `admin` or `manager` requests report for valid date range | Returns `200 OK` with accurate totals matching paid orders |
| RPT-N01 | Negative | `cashier` accesses reports | `cashier` navigates to `/id/reports` or calls report API | UI menu hidden; API returns `403 Forbidden` |
| RPT-N02 | Negative | Invalid date range | `start_date > end_date` | Rejected with `400 Bad Request` |

### G. WebSocket (`OrderSyncDO`)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| WS-P01 | Positive | Real-time order sync across clients | Connect two authenticated POS clients to `OrderSyncDO`; create/pay order on client A | Client B receives real-time order update event |
| WS-N01 | Negative | Unauthenticated WebSocket upgrade | Attempt WebSocket handshake without valid session/token | Connection rejected (`401`/`403`) |

### H. `print-data` (`GET /api/v1/orders/:id/print-data`)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| PRN-P01 | Positive | Fetch ESC/POS print payload | `GET /api/v1/orders/:id/print-data` as `admin`/`manager`/`cashier` for valid order | Returns `200 OK` with base64-encoded ESC/POS receipt commands |
| PRN-N01 | Negative | Unauthenticated `print-data` request | `GET /api/v1/orders/:id/print-data` without session | Rejected with `401 Unauthorized` |
| PRN-N02 | Negative | Non-existent or invalid order ID | `GET /api/v1/orders/invalid-id/print-data` | Rejected with `400 Bad Request` or `404 Not Found` |

### I. Rate Limiting & Security

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| SEC-P01 | Positive | Normal request rate within quota | Standard POS/API usage | Requests succeed without `429` |
| SEC-N01 | Negative | Excessive login/API requests | Burst requests exceeding rate-limit threshold | Returns `429 Too Many Requests` with `Retry-After` header |
| SEC-N02 | Negative | Disallowed CORS origin | Request from untrusted `Origin` header | CORS headers withheld / browser blocks response |
