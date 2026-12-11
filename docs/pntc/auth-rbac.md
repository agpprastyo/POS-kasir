# PNTC: Auth & RBAC (`admin`, `manager`, `cashier`)

Covers Better Auth sign-in/sign-out, session persistence, and role-based access control.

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
| AUTH-P05 | Positive | Role-based sidebar | Sign in as `manager` / `admin` | `manager` sees `Produk`, `Promosi`, `Laporan`, `Pengguna`, `Pengaturan` but not `Log Aktivitas`; `admin` sees all |
| AUTH-N05 | Negative | `cashier` hides admin menus | Sign in as `cashier` | Only `Ringkasan`, `Kasir`, `Transaksi`, `Pelanggan`, `Akun` visible; `Produk`, `Promosi`, `Laporan`, `Pengguna`, `Pengaturan`, `Log Aktivitas` hidden |
| AUTH-N06 | Negative | `cashier` opens admin URL directly | `cashier` navigates to `/id/product`, `/id/promotions`, `/id/settings`, `/id/users`, `/id/reports` or `/id/activity-logs` | Stays signed in; redirects to `/id/forbidden` ("Akses Ditolak") with a link back to `/id`; never `/en/login` |
| AUTH-N07 | Negative | API returns `403` while page loads | Role passes the UI guard but API answers `403` | Friendly "Akses Ditolak" page (route errors) or toast (queries/mutations) instead of the raw `Request failed with status code 403` |
| AUTH-N08 | Negative | `cashier` lands on dashboard / transactions | `cashier` opens `/id` and `/id/transactions` | No request to manager-only endpoints (`/reports/*`, `/users`); report widgets and the user filter are hidden; no `403` toast |
| AUTH-N09 | Negative | Burst of `403` responses | Several API calls return `403` at once | A single "tidak memiliki izin" toast (fixed toast id), not one per request |
| AUTH-N10 | Negative | Unknown role or unlisted API key | Role not in `admin`/`manager`/`cashier`, or API call missing from `rbacRules.ts` | Route guard redirects to `/id/forbidden`; `hasApiAccess` returns `false` (default deny) |
| AUTH-P06 | Positive | Login with valid Turnstile token | `TURNSTILE_SECRET` set; `POST /api/auth/sign-in/email` with header `cf-turnstile-response` accepted by siteverify | Request reaches Better Auth (not blocked) |
| AUTH-P07 | Positive | Login without Turnstile configured | `TURNSTILE_SECRET` unset (self-host, local dev); no `cf-turnstile-response` header | Request passes through; siteverify is not called |
| AUTH-P08 | Positive | Login limiter unavailable | `LOGIN_LIMITER` binding missing or `limit()` throws | Request is allowed (fail open) and the error is logged without the IP |
| AUTH-N11 | Negative | Login brute force from one IP | 11th `POST /api/auth/sign-in/email` within 60 s from the same `CF-Connecting-IP`; other routes unaffected | `429` error envelope (`Too many login attempts, please try again later`) |
| AUTH-N12 | Negative | Login without Turnstile token | `TURNSTILE_SECRET` set; no `cf-turnstile-response` header | `403` (`Turnstile verification failed`); siteverify is not called |
| AUTH-N13 | Negative | Login with invalid Turnstile token | `TURNSTILE_SECRET` set; siteverify answers `success: false` | `403` (`Turnstile verification failed`) |
| AUTH-N14 | Negative | siteverify unreachable | `TURNSTILE_SECRET` set; siteverify throws or answers non-2xx | `403` (fail closed); token is not logged |
| AUTH-P09 | Positive | Web login with Turnstile site key | Web built with `VITE_TURNSTILE_SITE_KEY`; open `/id/login`, widget gives a token, submit | Script loaded only on the login page; request carries header `cf-turnstile-response` with the token; redirects to `/id` |
| AUTH-P10 | Positive | Web login without site key | Web built without `VITE_TURNSTILE_SITE_KEY` (self-host, dev, e2e); sign in | No widget, no request to `challenges.cloudflare.com`, no `cf-turnstile-response` header; sign-in works |
| AUTH-N15 | Negative | Submit before the widget finished | Site key set; widget has not produced a token | `Masuk` button stays disabled |
| AUTH-N16 | Negative | Login answered `403` (Turnstile failed) | Site key set; API answers `403` | Message `Verifikasi gagal...` / `Verification failed...`; widget is reset and a fresh token is sent on retry |
| AUTH-N17 | Negative | Login answered `429` (rate limit) | Site key set; API answers `429` with `Retry-After: 42` | Message `Coba lagi dalam 42 detik` / `Try again in 42 seconds`; stays on `/login` |
| AUTH-P11 | Positive | Widget language and a11y | Site key set; open `/en/login` | Widget container is a labelled group (`Verification`); widget rendered with `language: en` |
| AUTH-N18 | Negative | Non-login page | Site key set; open `/id` signed in | No request to the Turnstile script |
| AUTH-N19 | Negative | Token expired before submit | Site key set; widget fires `expired-callback` | `Masuk` is disabled again; hint `Menunggu verifikasi...` |
| AUTH-N20 | Negative | Script blocked or widget error | Site key set; script request fails or widget fires `error-callback` | Alert `Verifikasi tidak dapat dimuat...` with a retry button; submit stays disabled until a token exists |
