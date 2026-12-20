# Native login for the Turnstile-protected API: design

Refs #509. Design only, no code. Context: `TURNSTILE_SECRET` is live on staging and prod, so `POST /api/auth/sign-in/email` without header `cf-turnstile-response` answers `403` (`api/src/middleware/loginGuard.ts`). The Bearer plugin is merged (#512, `docs/security.md`, "Bearer tokens for native clients"), but a native client (LokaKas Android, repo `agpprastyo/lokakas-mobile`) cannot solve a web widget.

## Summary

- Recommended: **Option B**, system browser (Custom Tab) login on the web origin, one-time code, PKCE, deep link back to the app. Turnstile stays solved by a real browser on the web page; no static secret, no Google dependency, no D1 migration.
- `loginGuard` and `LOGIN_LIMITER` are not touched. Self-host without Turnstile keeps the plain sign-in path.
- Option A (Play Integrity) is a possible add-on later; Option C is not a login gate.

## Threat model

Attacker: someone who unpacks the APK, or scripts `curl` logins against the API.
Assets: user accounts (credential stuffing, password guessing) and the login limit (10 / 60 s per IP, `LOGIN_LIMITER`) plus Turnstile cost for bots.

| Idea | Verdict |
|---|---|
| Static header or secret in the APK that skips Turnstile | **Rejected.** One `apktool` run extracts it; it then works for every script, forever, without a challenge. RFC 8252 section 8.5 says the same: a secret shipped in a public native client is not confidential ([RFC 8252](https://www.rfc-editor.org/rfc/rfc8252#section-8.5)). Rotating it means shipping a new APK. |
| Skip Turnstile for requests with a native `User-Agent` | Rejected: trivially forged. |
| Skip the limiter for native clients | Rejected: it is the only brute-force control. |
| Gate must hold something an attacker cannot copy out of the APK | Per-login proof: a Turnstile solved in a real browser (B) or a Google-signed device and app verdict (A). |

Out of scope: a rooted user stealing their own token, malware on the phone, a human farm solving Turnstile (same exposure as the web today).

## Options

| | A. Play Integrity token checked by the Worker | B. Custom Tab login page on web origin, one-time code, PKCE, deep link | C. Per-device registration after an authenticated login |
|---|---|---|---|
| Security | Med-High. Proves a genuine app build on a certified device (not a user). Rooted, emulator, sideloaded builds fail. Does not stop credential stuffing from real devices; no per-user control | Med-High. Same Turnstile as web; code is single use, 60 s, bound to the PKCE verifier and an exact redirect URI. A stolen password still needs a solved Turnstile | High once enrolled (non-extractable Keystore key), **but the first login still needs a gate**: it cannot replace A or B |
| Effort | High: Google Cloud project and Play Console link, service account secret, RS256 JWT to get a Google OAuth token in a Worker, decode call per login, verdict policy, mobile `StandardIntegrityManager` | Med: 2 API routes, 1 web page, `assetlinks.json` or scheme, `AppAuth`-style code in the app | Med-High: needs `devices` table and signing; see [trusted-device-shift.md](trusted-device-shift.md) |
| UX | Invisible, one extra request. Fails for sideloaded APKs and devices without Play services | Leaves the app for a browser tab; password manager works; session already in the browser means one tap | Invisible after enrolment; admin approval step |
| Self-host | Poor: tokens are decoded with a service account of the Cloud project linked to the app (the developer's), so self-hosters with Turnstile on cannot use the official app. Unset Turnstile: no impact | Good: pure Worker + web; without Turnstile the page is not needed | Good |
| Cost | Free to enable. Default **10,000 token requests/day and 10,000 decryptions/day** per Cloud project; more only for apps on Google Play with a linked project, request form, up to a week ([setup](https://developer.android.com/google/play/integrity/setup#understand-play-integrity-api-usage-limits)). Fee for the base API: not stated on the pages read (see Not verified) | None (Workers requests only) | None |

Play Integrity facts (official docs): standard requests need Android 5.0 (API 21)+ ([standard](https://developer.android.com/google/play/integrity/standard)); the app sends a `requestHash` (max 500 bytes) and the server decodes with `playintegrity.googleapis.com/v1/PACKAGE_NAME:decodeIntegrityToken`; Google rejects repeated decodes of one token (cleared verdicts); `LICENSED` needs a Play install, a sideload is `UNLICENSED`; `MEETS_DEVICE_INTEGRITY` is empty on rooted or emulated devices ([verdicts](https://developer.android.com/google/play/integrity/verdicts)); preparing the token provider is limited to 5 times per minute per app instance.

## Recommendation: B

Why: it is the standard pattern for public native clients (RFC 8252: external user-agent, PKCE, claimed `https` or reverse-domain redirect; [section 6](https://www.rfc-editor.org/rfc/rfc8252#section-6), [7](https://www.rfc-editor.org/rfc/rfc8252#section-7)). It reuses the Turnstile page and the limiter already in production, costs nothing, works on devices without Play services (cheap POS tablets) and on self-host. A can be added later as a second, optional signal.

### Flow

1. App creates `code_verifier` (43+ random chars), `code_challenge = S256(verifier)`, `state`; opens a Custom Tab on `https://<web host>/<locale>/native-login?code_challenge=...&state=...&redirect_uri=...`.
2. Web page: no session, go to the normal login (Turnstile widget, `loginGuard`), then back. Session present: show "Continue to LokaKas app" button (explicit click, no auto-mint).
3. Button calls `POST /api/auth/native/code` (cookie session, `Origin` must be in `CORS_ORIGIN`, body `{codeChallenge, redirectUri}`). Server checks `redirectUri` against an exact-match allowlist, stores `{userId, codeChallenge, redirectUri}` for 60 s, returns the code; page navigates to `redirectUri?code=...&state=...`.
4. App checks `state`, calls `POST /api/auth/native/token {code, codeVerifier, redirectUri}` on the API host. Server deletes the code row atomically, checks verifier and redirect URI, creates a **new** session for that user and answers with header `set-auth-token` (same signed token as sign-in, `requireSignature: true` unchanged). Then `Authorization: Bearer <token>` as today.

### API surface

| Item | Decision |
|---|---|
| Routes | `POST /api/auth/native/code` (cookie auth), `POST /api/auth/native/token` (unauthenticated, code + verifier). Registered before the Better Auth catch-all in `api/src/index.ts`. No change to `/api/auth/sign-in/email`, `loginGuard`, `betterAuth.ts` options |
| Env | `NATIVE_REDIRECT_URIS` (vars, comma list, exact match, e.g. `https://app-lokakas.agprastyo.com/native/callback`). Unset: both routes answer `404` (self-host default off) |
| Code | 32 random bytes base64url; only its SHA-256 is stored; TTL 60 s; S256 only (no `plain`); single use via `DELETE ... RETURNING` |
| D1 migration | **No.** Rows live in the existing `verification` table (`identifier` = `native-code:<sha256>`, `value` = JSON, `expiresAt`). Expired rows are deleted on use; a cron sweep is a ponytail ceiling |
| Session | Separate session row per native login (sign-out of web does not revoke the app). Same `requireAuth`, active check, `requirePermission` afterwards |
| Logging | `LOGIN_SUCCESS` activity row on exchange; never log code, verifier or token |

### Rate-limit interaction

- Sign-in still passes `loginGuard`: 10 / 60 s per IP, then Turnstile. Native users reach it through the web page, so counts are the same as web.
- The two new routes sit under the global `RATE_LIMITER` (120 / 60 s, `/api/*`). They need no `LOGIN_LIMITER` budget: minting needs a valid session, exchanging needs a 256-bit code plus the PKCE verifier. Add a dedicated binding only if abuse shows up.

### Self-host

`TURNSTILE_SECRET` unset: the app signs in with plain `POST /api/auth/sign-in/email` and reads `set-auth-token`; it falls back to the browser flow only when the API answers `403` `Turnstile verification failed`. `NATIVE_REDIRECT_URIS` unset keeps the new routes off. Web build without `VITE_TURNSTILE_SITE_KEY` is unchanged.

### Test plan (PNTC IDs reserved, next free after `AUTH-P24` and `AUTH-N49`; rows are added by the implementing PRs, not by this one)

| ID | Scenario |
|---|---|
| `AUTH-P25` | Web login with cookie, mint code with allowed redirect, exchange with correct verifier: `200` + `set-auth-token`; Bearer calls `GET /api/v1/...` succeed |
| `AUTH-P26` | `TURNSTILE_SECRET` unset: plain sign-in returns `set-auth-token`; native routes `404` when `NATIVE_REDIRECT_URIS` unset |
| `AUTH-N50` | Sign-in with static native header or UA but no `cf-turnstile-response`: still `403` |
| `AUTH-N51` | Code reused, expired (> 60 s), or issued to another verifier: `400` / `401`, no token |
| `AUTH-N52` | `redirectUri` not in allowlist, or `codeChallenge` missing / not S256: `400` on mint |
| `AUTH-N53` | Mint without session, or with foreign `Origin`: `401` / `403` |
| `AUTH-N54` | 11th sign-in in 60 s still `429` (limiter untouched); deactivated user cannot mint or exchange |

## Sub-issues (1 PR each)

| # | Title | Files touched |
|---|---|---|
| 1 | `feat(api): native auth code mint and PKCE token exchange` | `api/src/routes/nativeAuth.ts`, `api/src/index.ts`, `api/src/types.ts`, `api/wrangler.jsonc` (vars, all envs), `api/test/native-auth.test.ts`, `docs/pntc/auth-rbac.md`, `pntc/unreferenced-baseline.txt` (only shrinks) |
| 2 | `feat(web): native-login consent page` | `web/src/routes/$locale/native-login.tsx`, locale files, `web/public/.well-known/assetlinks.json` (needs release cert SHA-256 from the owner), `web/tests/e2e/native-login.spec.ts` |
| 3 | `docs: native client login contract and rollout` | `docs/security.md` (new section), `docs/self-host.md`; rollout: staging first, then prod |
| mobile | `lokakas-mobile` issue (other repo): Custom Tab + AppAuth-style PKCE, App Link handler, direct sign-in first | not in this repo |

Not in scope: Play Integrity (A) and device registration (C); refresh tokens; iOS; changing `loginGuard`, the limiter or Turnstile keys; any wrangler secret or live resource change; Bot Fight Mode or zone rate rule tuning for native traffic.

## Not verified

- Whether Better Auth 1.7.x lets a custom plugin endpoint call `setSessionCookie` so the bearer hook adds `set-auth-token` automatically; the fallback is signing the token as `bearer` does. Check in sub-issue 1.
- Better Auth `oneTimeToken` plugin was read in docs only: it has no PKCE and ties the token to the current session, so it is not used.
- Play Integrity: no per-request price on the pages read; whether a self-hoster's own Cloud project could decode tokens of the official app; real latency of `decodeIntegrityToken` from a Worker.
- Android App Links verification on the target tablets and Custom Tab availability on devices without Chrome; behaviour of Bot Fight Mode on native HTTP clients.
- No code, staging or prod request was run for this document.

## Owner decisions

1. Approve B as the only gate for v1, and Play Integrity (A) deferred?
2. Redirect type: claimed `https` App Link on the web host (needs `assetlinks.json` and release cert fingerprint) or reverse-domain scheme (e.g. `com.agprastyo.lokakas:/auth`)?
3. Should native sessions expire sooner than web (shorter `expiresIn`), and may the app re-login via the same browser session without a password (one tap)?
