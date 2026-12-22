# Optional TOTP MFA: design note

Closes #449. Design only, no code. Better Auth is at `^1.7.29` (`api/package.json`), configured in `api/src/lib/betterAuth.ts` with `emailAndPassword`, `bearer`, and optional Google ID-token sign-in (#520). Its `twoFactor` plugin gives TOTP, backup codes, a lockout counter, and trusted devices, so no custom crypto.

## Summary

- Opt-in TOTP on Account > Security, next to `UpdatePasswordCard`. Default: nothing enforced.
- Enforcement is a later, per-role setting (roles with `user.manage` / `role.manage`), default off.
- Lost device: a super admin disables MFA for that user, logged. No email self-service (SMTP #131 not ready).
- Already-signed-in sessions (including offline checkout) are never challenged. MFA only gates creating a session.

## Current behavior (verified in code)

| Area | Fact | Where |
|---|---|---|
| Login guard | `POST /api/auth/sign-in/email` runs `loginGuard`: `LOGIN_LIMITER` (10/60 s per `CF-Connecting-IP`, fail open) then Turnstile (skipped when `TURNSTILE_SECRET` unset, fail closed otherwise). Google sign-in runs `loginRateLimit` only | `api/src/middleware/loginGuard.ts`, `api/src/app.ts:115` |
| Login audit | `LOGIN_SUCCESS` is written when the sign-in response is ok and carries `user.id`; `LOGIN_FAILED` on 401 | `api/src/app.ts:213-240` |
| Account page | Only `UpdateAvatarCard` and `UpdatePasswordCard` | `web/src/routes/$locale/_dashboard.account.tsx` |
| Offline | No offline login. Reload offline uses a cached copy of the user (max 24 h); the `httpOnly` cookie is never copied | `docs/offline-mode.md` |
| Roles | `isSuperAdmin` passes every `requirePermission`; `user.manage` and `role.manage` exist | `api/src/middleware/auth.ts`, `api/src/routes/users.ts` |
| Migrations | Last is `0011_workspaces.sql`. CI rejects table rebuilds without `-- ci:fk-safe` (#394) | `api/drizzle/`, `scripts/check-drizzle-migrations.sh` |

## Threat model

Goal: a stolen or guessed password alone is not enough to create a session for an MFA user.

| Who/what | Can read | Notes |
|---|---|---|
| D1 reader (backup file, `docs/backup-restore.md` export, DB admin) | `two_factor.secret` and `backup_codes` ciphertext only | Useless without `BETTER_AUTH_SECRET`. D1 backups on R2 therefore do not leak TOTP seeds |
| Holder of `BETTER_AUTH_SECRET` + D1 | Every TOTP seed and backup code | Same blast radius as forging sessions today. Keep the secret out of D1 and logs |
| The user | Seed once (QR at setup), backup codes once | `getTotpUri` re-reveals the seed; it needs the password. Do not call it from the UI after enrollment |
| Super admin | Nothing secret | Can only disable MFA, never read seeds or codes. `viewBackupCodes` is server-only and stays unused |
| Web/API logs | Must contain no codes | Never log request bodies of `/two-factor/*` |

| MFA does **not** protect | Why / mitigation |
|---|---|
| Stolen live session cookie or bearer token | Session already past MFA. Same limit as `docs/design/trusted-device-shift.md` |
| Phishing proxy relaying password and code in real time | TOTP is phishable. WebAuthn is the later upgrade |
| XSS on the web app | Script runs inside the session |
| Google sign-in | **Bypass.** Plugin challenges only credential endpoints. Decision: in `validateUserInfo`, reject Google sign-in for a user with `twoFactorEnabled` (`mfa_required_use_password`), same hook that already rejects inactive users |
| Direct D1 / Cloudflare dashboard access | Out of scope |

## Login flow

1. Client posts `sign-in/email`: `loginGuard` (limiter + Turnstile) runs unchanged.
2. No MFA: unchanged. MFA user: response is `{ twoFactorRedirect: true, twoFactorMethods: ["totp"] }`, **no session**, a short-lived signed 2FA cookie is set. `app.ts` must tolerate a body without `user` (no `LOGIN_SUCCESS` here).
3. Web shows a code step (6-digit TOTP, link "use backup code"). Calls `/api/auth/two-factor/verify-totp` or `verify-backup-code`; success sets the session.
4. Log `LOGIN_SUCCESS` after step 3 (extend `isSignIn` in `app.ts` to the two verify paths) and `LOGIN_FAILED` on their 401s.

Interactions:

- **Turnstile**: only step 1. The token is single-use and the verify endpoints need the 2FA cookie from step 1, so they cannot be called cold. No second widget.
- **Rate limit**: add `loginRateLimit` to `/api/auth/two-factor/verify-*` (same `LOGIN_LIMITER` bucket). A MFA login costs 2 hits, so a shared NAT gets about 5 logins/min. Check the headroom in sub-issue 1; raise the limit in `wrangler.jsonc` if needed. Per account, plugin lockout (`ACCOUNT_TEMPORARILY_LOCKED`, 429, shared across TOTP and backup codes) stops brute force; keep its defaults.
- **Staging smoke (#436)**: `apiLogin` posts `sign-in/email` with the dummy Turnstile token and expects a session. Smoke accounts (`E2E_*_PASSWORD`, the demo users) must stay without MFA. Enrollment is opt-in and enforcement is off, so nothing changes. If enforcement is ever switched on in staging, the smoke users need an exemption; do not give CI a TOTP seed.
- **Offline (#318/#319)**: MFA happens only at session creation, online. An existing session keeps working offline; the cached user copy and outbox are untouched. Logout while offline then login needs network already, so no regression. The 2FA cookie expires in minutes: a tablet that loses network between steps 1 and 3 restarts login.
- **Shared cashier tablets**: do not expose `trustDevice` (30-day skip of the code on a shared browser defeats MFA). Cashiers stay on password only unless they opt in. Enrolled users get the code step each login. `bearer` native clients follow the same two calls; `set-auth-token` arrives after step 3.
- **Enable/disable** need a fresh password (plugin default). Enabling or an admin reset revokes the user's other sessions (same as deactivation in `users.ts`).

## Policy

| Mode | Behavior | Ships |
|---|---|---|
| Optional (default) | Any user may enable on Account > Security | Phase 1 |
| Required per role | Setting `mfa_required` lists role ids (UI offers roles holding `user.manage` / `role.manage`). A user of such a role without MFA gets `403 mfa_setup_required` on every route except `/api/auth/*`, `GET /me`, and the account page, which redirects to setup. Grace period optional | Phase 2, default off |
| Demo | Demo/staging accounts never enrolled, enforcement off, so showcase logins keep working | n/a |

Enforcement needs at least one super admin who has MFA enabled, or it locks everyone out: refuse to turn it on otherwise.

## Lost device and reset

- Backup code: a user with a code logs in and re-enrolls. Codes are consumed on use; the user can regenerate (invalidates the old set).
- No code: a **super admin** calls `DELETE /api/v1/users/:id/mfa` (super admin only, not merely `user.manage`, to avoid admin-vs-admin takeover). It deletes the `two_factor` row, sets `two_factor_enabled = 0`, deletes the user's sessions, and logs `MFA_RESET` (entity `USER`, `details.by`) through `logActivity`. User enable/disable also log `MFA_ENABLED` / `MFA_DISABLED`.
- Last super admin locked out: break-glass documented in `docs/operations.md` as a one-off `wrangler d1 execute` that does the same two statements. Owner action, logged by hand.
- No email reset until SMTP (#131) exists. Re-evaluate then; never auto-approve.

## Secret handling

- TOTP seed: plugin stores it encrypted with `BETTER_AUTH_SECRET` (`symmetricEncrypt`). SHA-1, 6 digits, 30 s, +-1 window (plugin defaults, what authenticator apps expect).
- **Backup codes are not hashed by the plugin.** Default storage is `plain` JSON. Options are `"encrypted"` (same key as the seed) or custom `encrypt`/`decrypt`; verification decrypts the list and compares, so true hashing is not possible without forking the endpoint. Proposal: `storeBackupCodes: "encrypted"`. Shown once at enrollment and on regenerate, never retrievable over HTTP. This deviates from "stored hashed" in #449; see open questions.
- Rotation: changing `BETTER_AUTH_SECRET` already invalidates sessions (and signed cookies). With MFA it also makes every seed and backup set undecryptable, so all MFA users are locked out until reset. Rotation runbook: announce, rotate, super admin resets MFA for affected users (bulk statement) and users re-enroll. Sub-issue 1 must check whether 1.7 supports a secrets array (`secretConfig` suggests versioned keys) so rotation can re-encrypt instead. Document the result in `docs/security.md`.
- QR is rendered in the browser (no third-party QR service, no URI in logs). The `totpURI` is shown once.

## Schema and migration

Plugin schema: `user.twoFactorEnabled` (boolean, default false) and table `twoFactor`: `id`, `secret`, `backupCodes`, `userId` (FK `user.id`), `verified`, `failedVerificationCount`, `lockedUntil`. Generate with the Better Auth CLI, then hand-write `api/drizzle/0012_two_factor.sql` (keep snapshot/journal):

- `ALTER TABLE user ADD COLUMN two_factor_enabled integer NOT NULL DEFAULT 0;` (add-column, no rebuild).
- `CREATE TABLE two_factor (...)` with `user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE`, indexes on `secret` (plugin marks it indexed) and `user_id`.
- No `DROP`/rebuild, so `scripts/check-drizzle-migrations.sh` passes without `ci:fk-safe`. D1 enforces FKs: the new table references `user`, never the reverse, and `user` is not rebuilt (#394).
- Drizzle: export `twoFactor` and the `twoFactorEnabled` column from `api/src/db/schema.ts`; model names must match the adapter (`schema` is passed whole in `betterAuth.ts`).
- `shared/`: add `twoFactorEnabled` to the user/me type; `mfaRequired` to `Me` in phase 2. Offline cached user copy needs no change.
- Rollback: plugin removal leaves the table unused. Users with MFA would log in with password only, so roll back only with a reset notice.

## Sub-issue split (to create after owner approval)

| # | Title | Files touched |
|---|---|---|
| 1 | api: twoFactor plugin + migration | `api/src/lib/betterAuth.ts` (plugin, `appName`, `storeBackupCodes`, Google guard in `validateUserInfo`), `api/src/app.ts` (`loginRateLimit` on verify paths, `LOGIN_SUCCESS`/`LOGIN_FAILED` on verify paths, tolerate no-`user` body), `api/src/db/schema.ts`, `api/drizzle/0012_two_factor.sql` + meta, `shared/src/users.ts`, api tests, PNTC scenarios in `docs/pntc` |
| 2 | web: setup card + login code step | `web/src/components/account/TwoFactorCard.tsx` (new), `web/src/routes/$locale/_dashboard.account.tsx`, `web/src/routes/$locale/login.tsx`, `web/src/lib/api/query/auth.ts`, `web/src/lib/locales/{en,id}.json`, QR dependency only if none can render locally (check first), `landing/src/i18n.ts` (en + id) |
| 3 | admin reset, enforcement, docs | `api/src/routes/users.ts` (reset route), `api/src/lib/activity.ts` actions, `api/src/middleware/auth.ts` + `api/src/routes/settings.ts` (phase 2 enforcement), `web/src/routes/$locale/_dashboard.users.tsx`, `web/src/routes/$locale/_dashboard.settings.tsx`, `docs/security.md`, `docs/operations.md` (break-glass, rotation), `docs/offline-mode.md` (one line) |

Order: 1, then 2 and 3 in parallel. Each is one PR. An epic holds the checklist.

## Open questions for the owner

1. Backup codes: accept `"encrypted"` instead of hashed, or fork the verify endpoint to store hashes (more code, own crypto)?
2. Is enforcement for `user.manage` / `role.manage` roles wanted in v1 or only opt-in first?
3. Google sign-in for an MFA user: block (proposed) or accept as already strong?
4. Is a lockout (the last super admin) recoverable only via `wrangler d1 execute` acceptable?
5. Raise `LOGIN_LIMITER` above 10/60 s to absorb the second step?
