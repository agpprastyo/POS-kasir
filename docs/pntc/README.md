# PNTC (Positive & Negative Test Cases) — Staging

This directory contains feature-scoped Positive & Negative Test Cases (PNTC) for **POS-kasir** on the staging environment, along with live staging verification and local Playwright E2E results.

## Test Suites

- [Auth & RBAC](./auth-rbac.md) — Better Auth sign-in/sign-out, session handling, and `admin` / `manager` / `cashier` RBAC
- [Products & Inventory](./products-inventory.md) — Product/category catalog, CRUD permissions, and atomic oversell prevention
- [Orders & Checkout](./orders-checkout.md) — Cash, Static QRIS, Midtrans Dynamic QRIS (optional), and idempotency
- [Promotions API](./promotions.md) — Promotion edit/toggle, percentage cap, 404 and RBAC on the Worker routes
- [Shifts & Reports](./shifts-reports.md) — Shift open/close, scheduled cron cleanup, and sales/revenue reports
- [Activity Logs API](./activity-logs.md) — Log coverage for mutations, `GET /activity-logs` paging and filters, failed login rows
- [Responsive](./responsive.md) — No horizontal overflow at 375/768/1024/1440 px (light + dark), tablet cart, 44px tap targets
- [Realtime, Print & Security](./realtime-print-security.md) — `OrderSyncDO` WebSocket, `print-data` ESC/POS receipts, rate limiting, and CORS/security

## Live Staging Verification

### Headless Connectivity (`curl -sSI --max-time 10`)

Without a Cloudflare Access session or service token, all three staging endpoints return `302 Found` redirecting to Cloudflare Access login (`www-authenticate: Cloudflare-Access`):

- `https://staging-kasir.agprastyo.com` → `302 Found`
- `https://staging-app-kasir.agprastyo.com` → `302 Found`
- `https://staging-api-kasir.agprastyo.com/healthz` → `302 Found`

### Authenticated Browser Verification (Orca Browser Tabs)

| URL | Status | Observation |
| --- | --- | --- |
| `https://staging-kasir.agprastyo.com/` | **OK** | Landing page renders (`POS Kasir — Sistem Kasir Modern UMKM di Cloudflare Edge`). |
| `https://staging-api-kasir.agprastyo.com/healthz` | **OK** | Returns `{"success":true,"message":"Healthy","data":{"status":"ok","timestamp":"2026-12-06T07:29:18.511Z"}}`. |
| `https://staging-app-kasir.agprastyo.com/id/login` | **Issue Found (`405`)** | Login page renders with demo credentials (`admin@example.com` / `passwordrahasia`), but submitting the form returns `Request failed with status code 405`. |

## Automated Playwright E2E Results (`web/tests/e2e`)

Executed via `cd web && bun run build && bun run test:e2e` against local `vite preview --port 4173` with `mockApi`: **13 passed (5.6s)** (`auth.spec.ts`: 6, `checkout.spec.ts`: 6, `smoke.spec.ts`: 1).

Guard (#106): every spec imports `test` from `web/tests/e2e/support/test.ts`, which fails the test on any uncaught `pageerror` or when the app error page (`[data-error-page]`) is shown. Do not import `test` from `@playwright/test` directly.
