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
