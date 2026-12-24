# PNTC: Auth & RBAC (custom roles and permissions)

Covers Better Auth sign-in/sign-out, session persistence, and permission-based access control with built-in (`super_admin`, `admin`, `manager`, `cashier`) and custom roles.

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
| AUTH-N10 | Negative | Role without the needed permission, or API call not in `rbacRules.ts` | Signed-in user whose permissions lack the one a route/menu needs (an unknown or custom role without a list holds none), or an API call missing from `rbacRules.ts` | Route guard redirects to `/id/forbidden`; `hasApiAccess` returns `false` (default deny). Routes open to every signed-in user (`"any"`, e.g. `/id/order`) stay open; the API (`requireAuth`) still answers `403` for a role that does not exist |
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
| AUTH-P12 | Positive | Admin creates a user | Admin session; `POST /api/v1/users` with `name`, `email`, `password` (min 8, same as Better Auth change-password), `role` | `201`; user row without any secret column; new user can sign in with that password |
| AUTH-P13 | Positive | Admin edits a user | Admin session; `PUT /api/v1/users/:id` with `name`, `email` and/or `role` (partial) | `200` with the updated user; no password or hash in the response |
| AUTH-N21 | Negative | Invalid create/update body | Admin session; password under 8 chars, bad email, unknown role or blank name | `400` `Validation error`; nothing is written |
| AUTH-N22 | Negative | Non-admin creates or edits a user | Manager session; `POST /users` or `PUT /users/:id` | `403` |
| AUTH-N23 | Negative | Create or edit without session | No cookie; `POST /users` or `PUT /users/:id` | `401` |
| AUTH-N24 | Negative | Duplicate email | Admin session; email already used (any letter case) on `POST /users` or another user's `PUT /users/:id` | `409` `Email already registered`; existing user untouched |
| AUTH-N25 | Negative | Admin changes own role | Admin session; `PUT /users/<own id>` with `role` | `400` `Cannot change your own role`; other fields of self can still be edited. Sending the unchanged role is allowed (AUTH-P14), so the acting admin always stays admin |
| AUTH-N26 | Negative | Edit unknown user | Admin session; `PUT /users/<unknown id>` | `404` `User not found` |
| AUTH-P14 | Positive | Admin edits own profile from the dialog | Admin session; `PUT /users/<own id>` with `name`, own `email` and own unchanged `role` | `200`; role stays `admin` |
| AUTH-P15 | Positive | Changed email signs in | Admin changes a user's email (any letter case) | User signs in with the new (lowercased) email; old email gets `401` |

`PUT /users/:id` has no password field: there is no admin password reset yet. It also works on deactivated users (needed to fix a user before reactivating).

## Custom RBAC (#129, stage 1 API: #356, web: #357, docs: #358)

Access is gated by permission (`requirePermission`), not role name. `super_admin` passes every
check. Built-in roles `admin`/`manager`/`cashier` are system roles (editable, not deletable) whose
permission sets match the previous role behaviour; existing `admin` users become `super_admin` in
the migration. Web menus, buttons and routes are gated by permission, not role name (#357); the web reads the permission list from one function (`web/src/lib/auth/access.ts`).

`GET /api/v1/me` (any signed-in user, `requireAuth` only) returns the caller's own
`{ id, name, email, role, roleId, permissions, isSuperAdmin }` in the usual envelope. The web calls it
after sign-in to know which menus and routes to show. Permissions are read fresh from the role row on every call.
`/api/auth/get-session` and `/api/v1/users` keep their current shape.

The legacy `user.role` column no longer exists (dropped by migration `0014_drop_user_role.sql`, #609). A user's role is `user.role_id` -> `roles.name`, and the active workspace membership decides the role. The auth answers `sign-in/email`, `sign-in/social`, `sign-up/email` and `get-session` still carry `user.role` (the role name from the membership), so existing clients keep working; new code reads `GET /api/v1/me` instead.

Web access map (`ROUTE_PERMISSIONS` in `web/src/lib/auth/permissions.ts`; menus use the same map, so a hidden menu and a forbidden route always agree). `super_admin` opens everything; a route marked `any` is open to every signed-in user; a user without the permission is redirected to `/id/forbidden`, the session is kept.

| Route | Needs (any one) |
| --- | --- |
| `/id`, `/id/order`, `/id/transactions`, `/id/customers`, `/id/account` | `any` |
| `/id/product` | `product.create`, `product.update`, `product.delete` |
| `/id/promotions` | `promotion.create`, `promotion.update`, `promotion.delete` |
| `/id/settings` | `settings.manage`, `category.create`, `category.update`, `category.delete` |
| `/id/users` | `user.read` |
| `/id/reports` | `report.view` (`/id/reports/<own id>` is `any`) |
| `/id/activity-logs` | `activity_log.view` |
| `/id/roles` | `role.manage` |

`GET /api/v1/roles` is readable with `role.manage`, `user.create` or `user.update` (the user form needs the role list); create, update and delete stay `role.manage` only, and `GET /api/v1/roles/permissions` stays `role.manage`.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| AUTH-P16 | Positive | Bootstrap first user | Empty `user` table; `POST /api/auth/sign-up/email` with valid name/email/password | `200`; user row has `role = super_admin`, `role_id = role-super-admin`; can sign in and call `GET /roles` (`200`, 4 system roles) |
| AUTH-N27 | Negative | Public sign-up after bootstrap | Any user exists; `POST /api/auth/sign-up/email` again | `403` `Registration is closed`; no second account created unauthenticated |
| AUTH-N28 | Negative | Super admin cannot be demoted/deactivated/deleted via API | Super admin session; `PUT /users/<super admin id>` with another `roleId`, `POST /users/<id>/toggle-status`, or `DELETE /users/<id>` (self or other super admin) | `403` in all cases; target keeps `role-super-admin` and stays active. Grant/revoke only via DB or `api/scripts/create-admin.mjs` (`--promote`/`--demote`) |
| AUTH-N29 | Negative | Non-super user manager cannot grant super admin | User whose role has `user.create` (not super admin); `POST /users` with `roleId = role-super-admin` | `403`; creating a normal user with the same session still works (`201`) |
| AUTH-P17 | Positive | Custom role allows only its permissions | Super admin creates role with `["product.create", "product.update"]` and a user in it; `POST /api/v1/products` | `201`; user can still read products (`GET /api/v1/products` `200`) |
| AUTH-N30 | Negative | Custom role blocked outside its permissions | Same product.create+update user calls `DELETE /api/v1/products/:id`; a user in a role with `[]` permissions calls `POST /api/v1/products` | `403` in both cases |
| AUTH-P18 | Positive | Role management lifecycle | Super admin: create custom role, `PUT /roles/:id` rename, `DELETE /roles/:id` while unassigned | `201` / `200` / `200`; the role name lives only in `roles` (users no longer carry a copy, so a rename has nothing else to update) |
| AUTH-N31 | Negative | System/in-use roles cannot be deleted; super admin role cannot be edited | `DELETE /roles/role-cashier`; `DELETE /roles/<id of role with users>`; `PUT /roles/role-super-admin` | `403` system role / `409` role in use / `403` super admin role |
| AUTH-N32 | Negative | Roles API needs `role.manage` | Cashier session; `GET /roles`, `GET /roles/permissions`, `POST /roles` | `403` in all cases |
| AUTH-P19 | Positive | Concurrent bootstrap sign-ups make exactly one super admin | Empty `user` table; two concurrent `POST /api/auth/sign-up/email`; a rejected (invalid) sign-up first | Invalid attempt releases the bootstrap claim; exactly one of the concurrent pair gets `200` (the other `403`), and exactly one `role-super-admin` user exists |
| AUTH-N33 | Negative | Non-super cannot assign/widen roles beyond own permissions | `user.create` holder (not super) assigns a role containing `role.manage`, or promotes a user to built-in `admin` via `PUT /users/:id`; `role.manage` holder widens a role with `settings.manage` via `PUT /roles/:id` | `403` in all cases; assigning a subset role (`role-cashier`) still `201`, narrowing own role permissions still `200` |
| AUTH-N34 | Negative | Non-super cannot edit a super admin profile | Built-in `admin` session; `PUT /users/<super admin id>` with new `name`/`email` (no role change) | `403`; super admin row unchanged. A super admin editing a super admin profile still gets `200` |
| AUTH-N35 | Negative | Every non-public route rejects anonymous requests | No cookie; call each route registered in `api/src/index.ts` except the allowlist in `api/test/route-auth-coverage.test.ts` (`/healthz`, `/assets/*`, `/api/v1/assets/*`, Midtrans webhook, Better Auth) | `401`; a new route not on the allowlist and not `401` fails the test |
| AUTH-N36 | Negative | Cashier blocked on permission-gated routes | Cashier session; call each route whose required permission (table in the test) is not in `builtinRolePermissions.cashier` | `403`; routes marked `any` never answer `401`/`403` for a cashier; widening a permission shows up as a diff in the table |
| AUTH-N37 | Negative | User write permissions cannot touch a user whose role outranks them | Actor with only `user.create` + `user.update` + `user.delete` + `user.read`; target in a role that also has `report.view`. `PUT /users/:id` (profile and role demotion), `POST /users/:id/toggle-status`, `DELETE /users/:id`; same calls without session / on unknown id | `403` (`Forbidden: cannot manage a user whose role has permissions you do not hold`), target row unchanged; `401` without session; `404` unknown id |
| AUTH-P20 | Positive | `user.create`/`update`/`delete` still manage users at or below their own permissions | Same actor edits, deactivates, deletes a `cashier`; a super admin edits a user in a bigger role | `200` in all cases |
| AUTH-P21 | Positive | Audit log records role and permission changes | `PUT /users/:id` with a new `roleId`; `PUT /roles/:id` with new `permissions`; `PUT /users/:id` without role change | `activity_logs.details` holds `roleId: {old, new}` and `permissions: {added, removed}`; no role diff when the role is unchanged |
| AUTH-N38 | Negative | Role delete cannot orphan `user.role_id` | A user is assigned the role between the in-use check and `DELETE /roles/:id` (statement-level race); plus `404` unknown, `403` system role / no permission, `401` | `DELETE` is one conditional statement: `409 Role is in use`, role row kept, no user with a missing role; unassigned role still `200` |
| AUTH-N39 | Negative | Failed bootstrap promotion releases the claim | Empty `user` table; first `POST /api/auth/sign-up/email` succeeds but the `super_admin` promotion write fails | `500`; the unpromoted user is removed and `bootstrap_claimed` released; a retry sign-up gets `200` and becomes `role-super-admin` |
| AUTH-N71 | Negative | Assigning a role cannot orphan `user.role_id` (#513) | The target role is deleted between `resolveRole` and the write, for `PUT /users/:id` (`roleId`) and `POST /users` (statement-level race); plus unraced assign still works | Both routes `400 Invalid role`: user keeps the old role / is not created (no account row either), no user with a missing role; unraced `PUT` `200`, `POST` `201` |
| AUTH-N72 | Negative | Bootstrap cleanup failure keeps the original error (#513) | First sign-up succeeds, the `super_admin` promotion write fails, and the cleanup `DB.batch` also fails | `500` from the promotion error; both errors logged with `console.error` |
| AUTH-N73 | Negative | Sign-up without `user.id` releases the claim (#513) | Empty `user` table; sign-up returns `200` but the body has no `user.id` | `bootstrap_claimed` released, so bootstrap is not closed forever |
| AUTH-P33 | Positive | User in a custom role sees only permitted menus | Sign in with a role holding only `product.create` + `product.update` | Sidebar shows `Ringkasan`, `Kasir`, `Transaksi`, `Pelanggan`, `Akun`, `Produk`; `Laporan`, `Pengguna`, `Pengaturan`, `Promosi`, `Log Aktivitas` hidden |
| AUTH-N74 | Negative | Route without its permission | Role without `user.read` / `report.view` opens `/id/users` / `/id/reports` | Redirects to `/id/forbidden`, session kept |
| AUTH-P34 | Positive | Own permissions via `/me` | Signed-in user (custom role, and `super_admin`) calls `GET /api/v1/me` | `200` with exactly the own role name, `roleId`, `permissions`, `isSuperAdmin`; `/auth/get-session` has no new fields from `/me` (its `activeWorkspaceId` is AUTH-P38) |
| AUTH-N76 | Negative | `/me` without a session | `GET /api/v1/me` with no cookie | `401` |
| AUTH-N79 | Negative | `/me` fails with something other than 401 | `GET /api/v1/me` answers `500`, `429` or `403` while `get-session` succeeds | Session query still succeeds, `permissions` is empty (shared pages only); a `401` from `/me` signs the user out |
| AUTH-P35 | Positive | `user.create`/`user.update` alone reads the role list | Role with `user.create` + `user.update` only calls `GET /api/v1/roles` | `200` with all roles; `POST`/`PUT`/`DELETE /roles` and `GET /roles/permissions` answer `403` |
| AUTH-N78 | Negative | No role access without either permission | Role with `user.read` / `report.view` calls `GET /api/v1/roles` | `403` |
| AUTH-P32 | Positive | Super admin creates a role in the web | Super admin opens `/id/roles`, `Tambah Peran`, enters a name, ticks permissions from the fixed list | `POST /roles` carries exactly the ticked permissions; the role appears in the table |
| AUTH-N75 | Negative | Super admin role is not editable in the web | Super admin opens `/id/roles` | `super_admin` row has no edit/delete; built-in `cashier` has edit but no delete |
| AUTH-N77 | Negative | `/roles` without `role.manage` | Role without `role.manage` opens `/id/roles` | Redirects to `/id/forbidden`, session kept |
| AUTH-P36 | Positive | User form lists custom roles for `user.create`/`user.update` without `role.manage` | Signed-in user with `user.create` + `user.update` only opens the user form in the web | Custom roles appear next to the built-in ones; the roles page stays hidden |
| AUTH-P22 | Positive | Users table labels `super_admin` and custom roles | Users list with a `super_admin` user and a custom-role user | Badge shows the translated `Super Admin` (id + en) and the custom role name as is, never a raw `users.roles.*` key |

| AUTH-P52 | Positive | Migration `0015_granular_permissions` keeps effective access (#639) | Roles in `default` and another workspace (built-ins, a custom role, one role per old key, junk keys) before and after the migration; every gated route evaluated with the old and the new key set | Same answer for every route; `admin`/`manager`/`cashier` equal the new presets; every role gains `pos.use` + `data.read`; unknown keys dropped; no role row lost; re-running changes nothing. Only widening: a legacy `user.manage` without `user.view` can now also list users (implied `user.read`) |
| AUTH-P53 | Positive | `normalizePermissions` adds only the implied read (#639) | Random permission sets; `product.delete` alone; `["pos.use", "report.view"]` | Result equals the closure (input + `<res>.read` for every resource with create/update/delete), idempotent, deduplicated, canonical order; nothing else is added |
| AUTH-P54 | Positive | Every permission has a role-form label (#639) | Compare `permissions` in `shared` with `roles.permissions` in `en.json` and `id.json` | Every permission has a label in both locales; no label for a removed permission |
| AUTH-N87 | Negative | Role API never trusts the client's implication (#639) | `POST /roles` with `["product.delete"]` only; `PUT /roles/:id` with `["user.create"]`; old key `product.write`; a non-super actor without `product.read` posting `["product.delete"]` | Stored and returned set includes the implied read (`product.read`, `user.read`); `product.write` is `400`; actor lacking the implied read gets `403` (anti-escalation checks the closure) |

## Bearer token for native clients (#507)

Better Auth `bearer()` plugin (`api/src/lib/betterAuth.ts`). Tests: `api/test/bearer-auth.test.ts`.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| AUTH-P23 | Positive | Bearer token authenticates | `POST /api/auth/sign-in/email`, take response header `set-auth-token`; `GET /api/v1/products` with `Authorization: Bearer <token>` (scheme case-insensitive) | `200`, same as the cookie session |
| AUTH-P24 | Positive | Cookie auth unchanged | Sign in, call a protected route with the `Cookie` only | `200`; `set-auth-token` is absent on non-sign-in and failed sign-in responses |
| AUTH-N40 | Negative | Bad bearer token | No header, `Bearer` without token, garbage, tampered signature, extra suffix, `Basic <token>`, raw token without scheme | `401` in all cases |
| AUTH-N41 | Negative | Revoked or expired bearer token | Token after `POST /api/auth/sign-out`; token whose session `expires_at` is past | `401` |
| AUTH-N42 | Negative | Bearer session follows RBAC | Bearer of super admin vs cashier on `GET /api/v1/roles`; bearer of deactivated user; cashier role changed after sign-in | `200` / `403`; deactivated `403`; permissions read fresh from the role row, not the token |
| AUTH-N43 | Negative | Bearer header does not bypass `loginGuard` | `POST /api/auth/sign-in/email` with a valid `Authorization: Bearer` header while limiter denies, or `TURNSTILE_SECRET` set without token | `429` / `403`; no `set-auth-token` |
| AUTH-N44 | Negative | CORS unchanged | `OPTIONS` preflight from an allowed origin requesting `authorization` | `Authorization` listed in allow-headers; origin echoed; credentials `true` |
| AUTH-N45 | Negative | Raw DB session token is not a bearer token | `Authorization: Bearer <raw token from the session table / list-sessions>` (no signature) vs the signed `set-auth-token` value | Raw `401`; signed `200` (`requireSignature: true`) |
| AUTH-N46 | Negative | `set-auth-token` exposure and refresh | Sign in; `GET /api/auth/get-session` with bearer, fresh and past the 1-day refresh age | Sign-in has `set-auth-token` but `Access-Control-Expose-Headers` is only `Retry-After` (browser cannot read it); fresh get-session has no header; refresh re-sends the same token and it still works |
| AUTH-N47 | Negative | Bearer signed with a foreign secret | `Authorization: Bearer <session token>.<HMAC made with another secret>` vs the same forgery made with the real secret (control) | Foreign `401`; control `200` (signature is verified against `BETTER_AUTH_SECRET`) |
| AUTH-N48 | Negative | URL-encoded raw DB session token | `Bearer` with the raw session token percent-encoded, or with an encoded `.` (`%2E`) and an empty or fake signature | `401` in all cases |
| AUTH-N49 | Negative | Extra or empty dot segments | `a.b.<sig>`, `<raw>.`, `<raw>.x.<sig>`, `x.<raw>.<sig>`, `<signed>.`, `<signed>.extra` | `401` in all cases |

## Google sign-in via ID token for native clients (#520)

Better Auth `socialProviders.google`, ID-token path only (`POST /api/auth/sign-in/social`, body `{provider:"google", idToken:{token}}`). Off while `GOOGLE_CLIENT_ID` is unset. Existing users only. Tests: `api/test/google-signin.test.ts` (Google's JWKS is replaced by a locally generated RSA key at the `fetch` seam; the library still verifies signature, `iss`, `aud`, `exp`, max age).

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| AUTH-P27 | Positive | Valid Google ID token, existing active user | Token with `aud` = `GOOGLE_CLIENT_ID`, `email_verified: true`, email of a seeded user; then `GET /api/v1/products` with `Authorization: Bearer <set-auth-token>`; sign in again | `200` + `set-auth-token`, Bearer call `200`, no new `user` row, one `google` account row (re-used on the second sign-in), `LOGIN_SUCCESS` activity row each time |
| AUTH-P28 | Positive | Feature off without `GOOGLE_CLIENT_ID` | `GOOGLE_CLIENT_ID` unset (self-host); same request with a valid token | `404` provider not found, no `set-auth-token`, no session or account row, Google keys not fetched |
| AUTH-P29 | Positive | No Turnstile on the social route | `TURNSTILE_SECRET` set, no `cf-turnstile-response` header; `POST /api/auth/sign-in/social` vs `POST /api/auth/sign-in/email` | Social `200` (siteverify not called); email `403` |
| AUTH-P30 | Positive | Originless native ID-token sign-in with a stale cookie (#554) | `POST /api/auth/sign-in/social` with a valid Google ID token, a stale session cookie, and no `Origin`, `Referer` or `Sec-Fetch-*` header; same request with an invalid token | Valid token: `200` with `set-auth-token`; invalid token: `401`, not `403 MISSING_OR_NULL_ORIGIN` (the cookie is dropped and the request reaches token verification) |
| AUTH-P31 | Positive | Custom role named like an i18n expression renders verbatim (#513) | Users list with roles named `$t(users.table.role)` and `{{x}}` | Badges show the exact names; no nesting or interpolation applied |
| AUTH-P47 | Positive | List my workspaces (#540) | `GET /api/v1/workspaces` as a user in two workspaces with different roles | `200` `[{id,name,slug,role}]`, `role` = role name in that workspace; only member workspaces; `[]` without membership |
| AUTH-P40 | Positive | One membership is active automatically (#540) | User in one workspace; any API request without `X-Workspace-Id` and without `POST /workspaces/switch` | Works as before, data of that workspace only |
| AUTH-N80 | Negative | Several memberships, none chosen (#540) | User in two workspaces; request with no header and no switch | `403`, `details.code = WORKSPACE_REQUIRED` |
| AUTH-N85 | Negative | No membership (#540) | Signed-in user without any `workspace_members` row | `403`, `details.code = NO_WORKSPACE` |
| AUTH-P41 | Positive | Switch, and header wins over session (#540) | `POST /workspaces/switch {workspaceId}`; then requests with and without `X-Workspace-Id` | Session stores the choice; header overrides it per request without rewriting the session |
| AUTH-N81 | Negative | Workspace the user is not in (#540) | `POST /workspaces/switch` or `X-Workspace-Id` with a workspace the user does not belong to or that does not exist | `403`, `details.code = WORKSPACE_NOT_MEMBER`; a bad header never falls back to the session |
| AUTH-P42 | Positive | Permissions follow the role in the active workspace (#540) | Same user, role with `user.read` in workspace B and without in `default` | `GET /users` is `200` with header B, `403` with header `default` |
| AUTH-P43 | Positive | `/users` is scoped to the active workspace (#540) | Admin of workspace B calls GET list, GET/PUT/toggle-status/DELETE `/users/:id` on users of B and on a user that is only in `default` | Only members of B are listed and readable; the `default`-only user answers `404` on every route and stays unchanged; roles shown are the ones in B |
| AUTH-P44 | Positive | User writes follow the active workspace's roles (#540) | `POST /users` and `PUT /users/:id` in workspace B with a B role, with a role of another workspace | The `workspace_members` row of B is written (create) / updated (role change); a role that does not belong to B is `400 Invalid role`; the new user can sign in |
| AUTH-N82 | Negative | Role in use by a membership (#540) | `DELETE /roles/:id` for a role only a `workspace_members` row uses | `409` while the membership exists; `200` once it is gone |
| AUTH-N83 | Negative | Stale session workspace choice (#540) | Session chose workspace B, then the user's membership in B is removed | Choice counts as unset: with >=2 memberships left `403 WORKSPACE_REQUIRED` and `get-session` `activeWorkspaceId = null`; with one left that one is active |
| AUTH-P45 | Positive | Branding cache is per workspace (#540) | Workspace B saves branding; `default` reads branding | B reads its own value; `default` keeps its own; the KV key carries the workspace id |
| AUTH-P46 | Positive | Order sync room per workspace (#540) | One socket in B and one in `default`; broadcast to each room | Each room reaches exactly its own socket; `default` keeps the name `default-store` |
| AUTH-N84 | Negative | No route creates a workspace (#540) | `POST/PUT/DELETE /api/v1/workspaces` | `404`/`405`; workspaces exist only by migration or direct SQL until the creation feature |
| AUTH-P48 | Positive | Activity log is written in the active workspace (#540) | Mutation with `X-Workspace-Id: B`; sign-in of users in one workspace | `activity_logs.workspace_id` = B for the mutation; sign-in logged in the user's only workspace |
| AUTH-P49 | Positive | Idempotency key is per workspace (#540) | Same user and `Idempotency-Key` in two workspaces | Handler runs once per workspace; rows carry `workspace_id` |
| AUTH-N86 | Negative | Idempotency fails closed without a workspace (#540) | A route using `requireIdempotency` runs with no `workspaceId` on the request | `500`, the handler does not run and no `idempotency_keys` row is written |
| AUTH-P38 | Positive | get-session shape unchanged plus `session.activeWorkspaceId` (#540) | `GET /api/auth/get-session` | Old fields intact; `session.activeWorkspaceId` is the resolved workspace (stored choice, else the only membership, else `null`); signed out stays `null` |
| AUTH-P39 | Positive | Migration 0012 over data (#540) | DB at 0011 with users; apply 0012 | `slug = default`; every user a `default` member with their `role_id`; triggers keep `default` membership in sync on insert/role change; delete cascades |
| AUTH-N55 | Negative | Wrong audience | Token signed correctly but `aud` is another client ID, or an array not containing ours | `401`, no `set-auth-token`, no session or account row |
| AUTH-N56 | Negative | Expired, wrong issuer, too old | `exp` in the past; `iss` = `https://evil.example.com`; `iat` older than 1 h | `401`, no session |
| AUTH-N57 | Negative | Bad signature | Signed with another RSA key; payload edited after signing; truncated signature; `alg: none`; `alg: HS256`; garbage strings | `401`, no `set-auth-token`, no session or account row |
| AUTH-N58 | Negative | Google `email_verified` is not `true` | `false`, `"false"` or missing, for an unlinked and for an already linked user | `403`, no new session, no `set-auth-token` |
| AUTH-N59 | Negative | Unknown email, no implicit sign-up | Valid token for an email with no user, with and without `requestSignUp: true` in the body | `401`, no `user`, `account` or `session` row created |
| AUTH-N60 | Negative | Deactivated user | `is_active = 0` (never linked); linked while active then deactivated; Bearer issued before deactivation | `403`, no session or `google` account row, no `set-auth-token`, a `LOGIN_FAILED` row (also written for the other social `403`s); the older Bearer gets `403` from `requireAuth` like the email path |
| AUTH-N61 | Negative | Social route is not an unlimited alternative | 11th `POST /api/auth/sign-in/social` in 60 s from one `CF-Connecting-IP` (`LOGIN_LIMITER`), valid token | `429` + `Retry-After: 60`, no session, Google keys not fetched; limiter key is the client IP |
| AUTH-N62 | Negative | No linking by unverified email | Google `email_verified: false`; local user with `email_verified = 0` | `401` (account not linked), no `google` account row, no session |
| AUTH-N63 | Negative | Same email, other Google subject | User already linked to Google `sub` A; token with the same email and `sub` B | `403`, `set-auth-token` absent, still exactly one `google` account row |
| AUTH-N64 | Negative | Redirect flow is not offered | `POST /api/auth/sign-in/social` without `idToken.token` (missing, empty object, non-JSON body) | `400`, Google not contacted, no session row |
| AUTH-N65 | Negative | Account/social plugin routes are closed | With `GOOGLE_CLIENT_ID` set, with and without a valid Bearer session: `POST /link-social`, `/unlink-account`, `/get-access-token`, `/refresh-token`, `GET /account-info`, `GET`/`POST /callback/google` | `404` each; no account row added; `POST /sign-in/social` still `200` |
| AUTH-N66 | Negative | Every Better Auth route is classified by path and method | Enumerate `createAuth(env).api` paths with their HTTP methods (provider on and off) against the served and blocked lists in the test | Maps are equal: a new route or a changed method after a better-auth bump fails the test until it is classified and, if account/social related, blocked in the `/api/auth/*` guard in `api/src/app.ts` |
| AUTH-N67 | Negative | Raw Google tokens are not stored | Sign in with Google twice (link, then re-sign-in) | `account.id_token`, `access_token`, `refresh_token` stay `NULL` for the `google` row |
| AUTH-N68 | Negative | Web requests keep the origin/CSRF check on the social route | `POST /api/auth/sign-in/social` with a session cookie and `Origin: https://evil.example.com`, `Origin: null`, `Referer: https://evil.example.com/x`, or only one of `Sec-Fetch-Site` (`cross-site` or `same-origin`), `Sec-Fetch-Mode`, `Sec-Fetch-Dest` | `403` each: `INVALID_ORIGIN` for the evil `Origin`/`Referer`, `MISSING_OR_NULL_ORIGIN` otherwise |
| AUTH-N69 | Negative | Cookie stripping is limited to the social route | `POST /api/auth/sign-in/email` with a session cookie and no `Origin` | `403` `MISSING_OR_NULL_ORIGIN` |
| AUTH-N70 | Negative | Bypass matches only the exact social path | `POST /api/auth/sign-in/social/` (trailing slash) with a session cookie and no `Origin` | Not bypassed: cookie kept, route not served (`404`) |
| AUTH-P50 | Positive | Migration 0014 drops legacy `user.role` over data (#357) | DB at 0013 with users carrying `role` + `role_id` (one `role_id` pointing at a deleted role); apply 0014 | Column `role` gone (migration is irreversible: restore from a D1 backup or Time Travel); every user keeps a valid `role_id` (dangling one re-mapped from the legacy name: `super_admin`/`admin`/`manager`, anything else `cashier`); `workspace_members` in `default` matches `role_id` |
| AUTH-P51 | Positive | Legacy-role users still sign in after 0014 (#357) | Same data after 0014; sign in and `GET /api/v1/me` | `user.role` in the sign-in answer and `role` in `/me` carry the role name resolved from `roles`; `roleId` and permissions unchanged; API/mobile response shape unchanged |
| GATE-N02 | Negative | `rbac.custom_roles` disabled | `POST /roles`, `PUT /roles/:id`, `DELETE /roles/:id` as a user holding `role.manage`; then `GET /roles`, `GET /roles/permissions` | The three writes answer `403` `{details: {code: "feature_disabled", feature: "rbac.custom_roles"}}` and the role row is unchanged; reads and the system roles stay `200` (#626) |
