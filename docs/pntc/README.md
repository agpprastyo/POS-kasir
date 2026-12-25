# PNTC (Positive & Negative Test Cases) — Staging

This directory contains feature-scoped Positive & Negative Test Cases (PNTC) for **LokaKas** on the staging environment, along with live staging verification and local Playwright E2E results.

## Test Suites

- [Auth & RBAC](./auth-rbac.md) — Better Auth sign-in/sign-out, session handling, and custom roles with permission-based RBAC (built-in `super_admin` / `admin` / `manager` / `cashier`)
- [Products & Inventory](./products-inventory.md) — Product/category catalog, CRUD permissions, and atomic oversell prevention
- [Orders & Checkout](./orders-checkout.md) — Cash, Static QRIS, Midtrans Dynamic QRIS (optional), and idempotency
- [Per-workspace limits](./limits.md) — `products` and `users` limits from the workspace resolver: `403 limit_reached` on create, update/delete allowed
- [Injected email sender](./email.md) — Optional `sendEmail` embed hook: password-reset/verification email, safe when unset or failing
- [Customers API](./customers.md) — Unique phone on create/edit (409), unknown id (404), `q`/`limit` search
- [Promotions API](./promotions.md) — Promotion edit/toggle, percentage cap, 404 and RBAC on the Worker routes
- [Shifts & Reports](./shifts-reports.md) — Shift open/close, scheduled cron cleanup, and sales/revenue reports
- [Activity Logs API](./activity-logs.md) — Log coverage for mutations, `GET /activity-logs` paging and filters, failed login rows
- [Scheduled D1 Backups](./backups.md) — Encrypted dump to R2, cron isolation/failure reporting, no public download, restore as documented
- [List pages](./lists.md) — Lists refetch in place (keep previous data, dimmed rows, error inside the table area)
- [Responsive](./responsive.md) — No horizontal overflow at 375/768/1024/1440 px (light + dark), tablet cart, 44px tap targets
- [Realtime, Print & Security](./realtime-print-security.md) — `OrderSyncDO` WebSocket, `print-data` ESC/POS receipts, rate limiting, and CORS/security
- [Offline App Shell](./offline.md) — Service worker precache, offline reload with indicator, no `/api` caching, per-build cache

## Test references (ratchet, #248)

Every scenario ID (`[A-Z]{2,6}-[PN][0-9]{2}`, a table row in these docs) must appear in an automated test: put it in the test name (`it("PROD-P12 category description saved", ...)`) or a comment (`// PNTC: PROD-P12`) in `api/test`, `web/tests`, `web/src` or `shared` (`*.test.*` / `*.spec.*`).

- Scenarios that cannot be automated (real payment gateway, physical device, visual judgement) get `[manual]` in the Scenario cell and are excluded.  Currently: `ORD-P03` (Midtrans dynamic QRIS needs a live gateway). The self-test (`--self-test`) proves the script fails on a fake missing ID.
- `pntc/unreferenced-baseline.txt` lists IDs that still have no test (backfill gradually: a PR touching an area references its IDs and deletes them from the file). It may only shrink: never add an ID. `sh scripts/pntc-check.sh --list` prints the current set.
- CI (`ci-web.yml`) runs `sh scripts/pntc-check.sh --self-test` and `sh scripts/pntc-check.sh`. It fails on an unreferenced ID that is not in the baseline (new scenario without a test) and on a baseline ID that is now referenced, manual or removed (delete it, so the count only goes down).
- Example module: `CANR-*` in `api/test/cancellation-reasons.test.ts` and `web/tests/e2e/cancellation-reasons.spec.ts`.

Retest screenshots and retest run reports are not committed; reports are kept in the private project tracker (verdict tables only). This directory holds the scenarios only.

## Live Staging Verification

### Headless Connectivity (`curl -sSI --max-time 10`)

Without a Cloudflare Access session or service token, all three staging endpoints return `302 Found` redirecting to Cloudflare Access login (`www-authenticate: Cloudflare-Access`):

- `https://staging.lokakas.id` → `302 Found`
- `https://staging-app.lokakas.id` → `302 Found`
- `https://staging-api.lokakas.id/healthz` → `302 Found`

### Authenticated Browser Verification (Orca Browser Tabs)

| URL | Status | Observation |
| --- | --- | --- |
| `https://staging.lokakas.id/` | **OK** | Landing page renders (`LokaKas — Kasir untuk UMKM di Cloudflare Workers`). |
| `https://staging-api.lokakas.id/healthz` | **OK** | Returns `{"success":true,"message":"Healthy","data":{"status":"ok","timestamp":"2026-12-06T07:29:18.511Z"}}`. |
| `https://staging-app.lokakas.id/id/login` | **Issue Found (`405`)** | Login page renders with demo credentials (`admin@example.com` / `passwordrahasia`), but submitting the form returns `Request failed with status code 405`. |

## Automated Playwright E2E Results (`web/tests/e2e`)

Executed via `cd web && bun run build && bun run test:e2e` against local `vite preview --port 4173` with `mockApi`: **13 passed (5.6s)** (`auth.spec.ts`: 6, `checkout.spec.ts`: 6, `smoke.spec.ts`: 1).

Guard (#106): every spec imports `test` from `web/tests/e2e/support/test.ts`, which fails the test on any uncaught `pageerror` or when the app error page (`[data-error-page]`) is shown. Do not import `test` from `@playwright/test` directly.
