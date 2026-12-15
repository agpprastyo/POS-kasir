# Trusted device check for opening shifts: research and design

Closes #286. Research only, no code. Context: #285 removed the unverified shift password field (`shared/src/shifts.ts`), so today the session cookie alone opens and closes shifts. Depends on RBAC (#129, PR #376, still open at time of writing; read-only here).

## Summary

- Gate `POST /shifts/start`, `/shifts/end`, `/shifts/cash-transaction` on a **registered device**, not only on a session.
- Recommended: admin-approved device registration, bound to a **non-extractable WebCrypto key** (ECDSA P-256) in IndexedDB. Server stores only the public key and verifies a per-request signature. No new dependency, no Cloudflare product, works on the existing Worker + D1.
- Upgrade path: same `devices` table can hold a WebAuthn credential later.
- Enforcement is a setting (default off), so existing and fresh self-host installs keep working until an admin registers terminals.

## Current behavior (verified in code)

| Area | Fact | Where |
|---|---|---|
| Auth | Better Auth email+password, sign-up disabled. Session cookie only: `SameSite=none; Secure` when any origin is https. No plugins, no device binding | `api/src/lib/betterAuth.ts` |
| Request auth | `requireAuth` calls `auth.api.getSession` on request headers, rejects inactive users (403), sets `c.var.user` `{id, name, email, role, image}` | `api/src/middleware/auth.ts` |
| Session rows | `session` table stores `ip_address`, `user_agent` (recorded, never enforced). Deactivating or deleting a user deletes their sessions | `api/src/db/schema.ts:35`, `api/src/routes/users.ts:189,215` |
| Shift routes | `use("*", requireAuth)` only. `/start` and `/end` act on the caller's own open shift; `/cash-transaction` requires the shift to be the caller's. No role or device check | `api/src/routes/shifts.ts` |
| Orders | `shiftId` = `SELECT id FROM shifts WHERE status = 'open' LIMIT 1`: any open shift, not per user or device | `api/src/routes/orders.ts:327` |
| Login guard | Only on `POST /api/auth/sign-in/email`: `LOGIN_LIMITER` (10/60 s per `CF-Connecting-IP`, fail open) then Turnstile (skipped when `TURNSTILE_SECRET` unset). `LOGIN_FAILED` rows record IP | `api/src/middleware/loginGuard.ts`, `api/src/index.ts`, `api/src/lib/activity.ts:51` |
| Topology | Web Worker proxies `/api/*` to the API Worker by service binding, so cookies are first-party on the web host | `web/worker/index.ts`, `docs/security.md` |
| Offline | Shift start/end and cash in/out stay online; closing a shift is blocked while the outbox is non-empty. IndexedDB already used (`pos-outbox`, catalog cache) | `docs/offline-mode.md` (K9), `web/src/offline/` |
| RBAC (PR #376) | `requireRole` replaced by `requirePermission(name)`; `AuthUser` gains `permissions` and `isSuperAdmin` (super admin passes every permission check). Shift routes get no permission in that PR | PR #376: `api/src/middleware/auth.ts`, `shared/src/rbac.ts` |
| Crypto/passkey libs | No passkey/WebAuthn plugin in installed `better-auth@1.7.29` (`node_modules/better-auth/dist/plugins`); `@better-auth/*` packages present are adapters only | `api/package.json` |

## Threat model

Goal: a stolen or shared **session token** cannot open or close a shift (or move drawer cash) from an unknown machine.

| Scenario | Prevented? | Why |
|---|---|---|
| Token/cookie replayed from another machine (log leak, curl, other browser, phished credentials followed by fresh login) | **Yes** for shift routes | No registered private key on that machine; password login alone is not enough |
| Attacker logs in with a stolen password from an unknown device | **Yes** for shift routes, **no** for login itself | Login guard is unchanged; the device gate sits after login |
| Origin/header forgery by a non-browser client | **Yes** | Gate checks a signature, not `Origin` |
| Cookie copied together with the registered browser profile (disk image, remote desktop) | Only with a non-extractable key and OS profile protection; plain cookie id: **no** | Key cannot be exported through the API, but malware running as the user can ask the browser to sign |
| XSS in the web app on a registered terminal | **No** | Script can call the signing key like the page does. Mitigated by the existing CSP/escaping work, not by this feature |
| Cashier lends a trusted terminal or their password to a colleague | **No** | Device proves the machine, not the person. Mitigation: `deviceId` in `activity_logs` and on the `shifts` row, for audit |
| Stolen token creating orders or reading data from an unknown machine | **No** (out of scope v1) | Only shift routes are gated. Extending to `POST /orders/:id/pay/manual` is a later option |
| Admin/manager on an unregistered laptop | Blocked from shift routes by design | No role bypass, otherwise a stolen super admin token skips the check; they register the laptop like any terminal |
| Clearing browser data, new tablet, storage eviction | Terminal becomes untrusted (fail closed) | Re-register. Ask `navigator.storage.persist()` as the outbox design already does |

## Options compared

Ratings: High / Med / Low (for security: strength against the goal above).

| | A1. Admin-approved device id in signed long-lived cookie | A2. Admin-approved device + non-extractable WebCrypto key (IndexedDB) | B. WebAuthn / passkey per terminal | C. Terminal PIN / pairing code | D. Cloudflare Access / mTLS |
|---|---|---|---|---|---|
| Security | **Low-Med.** Cookie travels with the session: anything that steals one usually steals both. Stops only a token replayed alone | **Med-High.** Private key cannot be read out; stolen token alone is useless. Weak against malware/XSS on the terminal | **High.** Hardware/OS bound, optional user presence (biometric) per action | **Low-Med as binding.** A bearer secret like a password: shareable, brute-forceable without limiter. Fine as an *enrollment* step | **High** at the network edge, but guards the whole site, not the shift action. Cannot see who is cashier |
| Cashier UX | None after approval | None after approval (silent signature) | Prompt every shift open/close; needs screen lock/biometrics on cheap Android tablets | Type a code once per terminal, or per shift if used as a gate (slow, gets written on sticky notes) | Transparent after cert install; installing client certs on tablets/iOS is painful |
| Offline | No change; shifts stay online | No change; signing is local, needs no extra request. Outbox sync needs no signature (orders not gated) | No change; ceremony is local, verification online | No change | No change for the SW-cached shell; the Access check only runs when the request reaches the edge |
| Self-host (no Cloudflare product) | Good. D1 + cookie | **Good.** Web Crypto is a browser built-in, one D1 table, verification with `crypto.subtle` in the Worker | Good, but HTTPS and a fixed RP ID (host) are required; a host move (see `docs/security.md` host migration) invalidates all credentials. New dependency (e.g. a WebAuthn server lib) | Good | **Poor.** Needs a Cloudflare Zero Trust account/plan feature and zone config; not possible on other hosts. Plan limits: verify before relying |
| Better Auth interaction | Cookie set by our own route; session untouched | Independent of the session: header on gated requests only; session untouched | Better Auth passkey is a separate package, not installed; roll own or add dep | Redeem endpoint is a new unauthenticated-ish route | None in app code; Worker sees the Access JWT header |
| RBAC (#129) | New `device.manage` permission to approve/revoke | Same | Same | Same | Not role-aware |
| Login guard (#243) | No change to login. Registration/redeem endpoints need their own limiter | Same; registration only creates a *pending* row | Same | **Needs** a dedicated limiter on code redemption: reuse the `LOGIN_LIMITER` pattern with a new binding | Rate limit unchanged; Access runs before the Worker |
| Complexity | Small | Small-Med (1 table, 1 middleware, one signing helper) | Med-High (ceremony, counters, attestation choices, fallback) | Small | Small in code, large in ops |

Verdict: A2 is the best fit. A1 is cheaper but gives a false sense of security (same problem as the removed password field). B is the strongest and a good phase 2. C is useful only as an enrollment option. D protects the network, not the action, and breaks the Cloudflare-free goal.

## Recommended design (A2)

### Data

New D1 table `devices` (migration after `0007_rbac`):

| Column | Note |
|---|---|
| `id` | UUID, sent by device |
| `name` | label such as "Kasir 1", set at registration, editable by admin |
| `kind` | `webcrypto` now; `webauthn` reserved |
| `public_key` | JWK/SPKI of the ECDSA P-256 public key |
| `status` | `pending` / `active` / `revoked` |
| `registered_by`, `approved_by` | user ids; `created_at`, `approved_at`, `last_seen_at` |

Add nullable `shifts.device_id` (audit, which terminal opened/closed) and `deviceId` in `logActivity` details for shift actions. Add `settings` key `trustedDevices.enforce` (`"true"`/absent) in the existing `settings` table.

### Flow

1. Terminal (any logged-in user) generates an ECDSA key pair with `extractable: false`, stores the `CryptoKey` in IndexedDB (structured clone), calls `POST /api/v1/devices/register {id, name, publicKey}` -> `pending`. Rate-limited per IP (own limiter, same fail-open pattern as `rateLimit`).
2. A user holding `device.manage` approves it in the web UI. Admin sees name, user agent and IP of the registering session (`session.ip_address`, `user_agent` already exist) to match the physical terminal.
3. For gated requests the web client sets headers `X-Device-Id`, `X-Device-Ts`, `X-Device-Sig` = signature over `METHOD|path|ts|sha256(body)`.
4. New `requireTrustedDevice` (after `requireAuth`) on the three shift POST routes: enforcement off -> pass; else device must be `active`, timestamp within +/- 60 s, signature valid. Failure -> `403` with the standard `fail()` envelope and a distinct message so the web shows "this device is not registered" instead of a generic error. `GET /shifts/current` is not gated (UI needs state).
5. Revoke = set `revoked`; takes effect on the next request (no session purge needed). Deactivating a user already purges sessions (`users.ts`).

### Edge cases

- **Bootstrap/lockout:** enforcement is off by default; admin registers and approves the first terminal, then turns it on. If every terminal is lost, admin registers a new one from any browser (registration is not gated) and approves it from another account or the DB (`api/scripts/` can gain a `--approve-device` option, same pattern as `create-admin.mjs --promote`).
- **Replay:** signed body hash + 60 s window. Replaying `/start` fails with "already have an open shift"; `/end` with "no open shift". `/cash-transaction` replay within 60 s could duplicate a row; add a one-time `X-Device-Nonce` kept in KV (60 s TTL) if this matters. Skipped in v1, ponytail ceiling.
- **Clock skew:** terminals with a wrong clock fail closed; error message names the skew.
- **Multiple tabs / users on one terminal:** key is per browser profile, not per user; any logged-in user on that profile is on a trusted terminal (shared-device threat accepted above).
- **Safari/iOS:** `extractable:false` keys in IndexedDB work, but storage can be evicted after inactivity (ITP 7-day rule applies to script-writable storage); the offline design already lists Safari as best effort. Document Chrome Android + desktop as supported terminals.

### RBAC (#129)

- Add permission `device.manage` (approve, revoke, rename, list). `admin` and `super_admin` presets get it; `manager`/`cashier` do not. Needs a new migration that patches the seeded `roles.permissions` JSON, and an entry in `shared/src/rbac.ts` (fixed list, single source).
- Shift routes themselves stay open to `cashier`. No `isSuperAdmin` bypass for the device gate.

### Login guard (#243)

- Login path unchanged; do not add device logic to `loginGuard`. A failed login from an unknown device is still counted by `LOGIN_LIMITER` and `LOGIN_FAILED` logging.
- New `device_check_failed` events go to `activity_logs` (entity `SHIFT` or new `DEVICE`) with IP, so repeated attempts are visible next to `LOGIN_FAILED`.

### Offline (docs/offline-mode.md)

Shifts stay online, so no queueing of signed requests. Outbox sync and `POST /orders` stay ungated, otherwise offline checkout would break. The `devices` check does not touch the service worker (`/api/*` is never cached).

## Epic proposal

**Epic: Trusted terminals for shift open/close** (research #286). Suggested milestone: **v0.9.0**, because #129 (stage 1 in PR #376) must merge first and v0.8.0 is RBAC. Order: 1 -> 2 -> 3 -> 4 -> 5; item 6 is optional.

| # | Sub-issue title | Scope | Files touched | Milestone |
|---|---|---|---|---|
| 1 | `feat(api): devices table, registration and approval API` | Migration, `devices` schema, `POST /devices/register`, `GET /devices`, `POST /devices/:id/approve`, `/revoke`; `device.manage` permission added to shared list + role presets migration; own rate limiter binding in `api/wrangler.jsonc` (all envs) | `api/drizzle/0008_*.sql`, `api/src/db/schema.ts`, `api/src/routes/devices.ts`, `api/src/index.ts`, `api/wrangler.jsonc`, `shared/src/devices.ts`, `shared/src/rbac.ts`, `shared/src/index.ts` | v0.9.0 |
| 2 | `feat(api): requireTrustedDevice on shift routes` | Signature verification middleware, `trustedDevices.enforce` setting, `shifts.device_id`, `deviceId` in activity log details, failure logging | `api/src/middleware/trustedDevice.ts`, `api/src/routes/shifts.ts`, `api/src/routes/settings.ts`, `api/src/db/schema.ts`, `api/drizzle/0009_*.sql`, `api/scripts/create-admin.mjs` (or new script) for recovery | v0.9.0 |
| 3 | `feat(web): device key, registration screen, signed shift requests` | Key generation + IndexedDB store, signing helper in the API client for the gated routes, "register this terminal" screen with pending state, clear "device not trusted" error in Open/Close shift modals | `web/src/lib/device/*`, `web/src/lib/api/client.ts`, `web/src/hooks/useShift.ts`, `web/src/components/modals/{Open,Close}ShiftModal.tsx`, locale files | v0.9.0 |
| 4 | `feat(web): admin devices page and enforcement toggle` | List/approve/revoke/rename, show registering IP and user agent, toggle enforcement; permission-gated (follows web gating from #357) | `web/src/routes/$locale/_dashboard.devices.tsx`, `web/src/lib/api/query/devices.ts`, settings page, locale files | v0.9.0 |
| 5 | `docs/test: PNTC, e2e and self-host notes for trusted terminals` | PNTC scenarios (`docs/pntc/auth-rbac.md`, `shifts-reports.md`): unknown device 403, revoked 403, enforcement off passes, bad clock, replay; self-host and rollout steps (register first, then enforce); update `docs/offline-mode.md` K9 note | `docs/pntc/*.md`, `docs/self-host.md`, `docs/offline-mode.md`, `api/test/devices.test.ts`, `web/tests/e2e/shifts.spec.ts` | v0.9.0 |
| 6 (optional) | `feat: WebAuthn credential kind and gate on cash payments` | Add `kind=webauthn` to `devices`; optionally gate `POST /orders/:id/pay/manual`; evaluate need after real-world use | depends on outcome | later |

Ponytail ceilings: no nonce store (add KV nonce when replay of cash-transaction matters), no attestation, no per-user device lists, no role bypass.

Open questions for the owner: (a) is gating cash movements (`/cash-transaction`) wanted in v1, or only start/end? (b) accept "shared trusted terminal" as out of scope? (c) v0.9.0 vs v0.8.0 once #129 lands.
