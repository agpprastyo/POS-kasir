# Security: Cloudflare rate limit

Production rate limit for zone `agprastyo.com`, kept in `scripts/cf-rate-limit.sh`.
Live rule: ruleset `2d380ad5c4df482d95fd7391443c9297`, rule `61c85ab45d994a5d9713ce19cb2e1bc5`.

Error logs and alerts: [operations.md](operations.md).

## Values

| Setting | Value | Reason |
| --- | --- | --- |
| Phase | `http_ratelimit` | Cloudflare rate limiting phase. |
| Action | `block` (HTTP 429) | Stop abusive clients; no challenge needed for API traffic. |
| Expression | `(http.host in {"api-kasir.agprastyo.com" "app-kasir.agprastyo.com" "kasir.agprastyo.com" "api-lokakas.agprastyo.com" "app-lokakas.agprastyo.com" "lokakas.agprastyo.com"})` | Cover API, app and landing (old and new hosts) with one rule (Free plan allows 1). |
| Characteristics | `cf.colo.id`, `ip.src` | Only option set Free allows: counted per client IP per Cloudflare location. |
| Requests per period | 100 (`RL_REQUESTS`) | Above normal POS/app use, below scripted abuse. |
| Period | 10 s (`RL_PERIOD`) | Only window Free allows. |
| Mitigation timeout | 10 s (`RL_TIMEOUT`) | Only value Free allows; client recovers quickly. |
| Description | `prod abuse limit` | |

## Free plan limits

- 1 rate limit rule per zone.
- Fixed 10 second period.
- Counted per Cloudflare location (`cf.colo.id`), not globally.

## Apply

Token needs `Zone > Zone WAF > Edit`. The CI token is Workers-only, so run manually:

```sh
export CLOUDFLARE_API_TOKEN=...   # never commit
export CLOUDFLARE_ZONE_ID=...
scripts/cf-rate-limit.sh --dry-run   # print JSON body only
scripts/cf-rate-limit.sh             # PUT; prints ruleset id and rules
```

Optional env: `RL_REQUESTS`, `RL_PERIOD`, `RL_TIMEOUT`, `RL_HOSTS` (space separated).
Exit is non-zero when Cloudflare returns `success` != true. The PUT replaces the whole entrypoint, so repeated runs give the same ruleset.

> **Warning:** `PUT` overwrites every other rule in the `http_ratelimit` phase of the zone. Add any manual rule to the script first, or it will be deleted on the next run.

## Raise the limit

- Higher `RL_REQUESTS`: run with e.g. `RL_REQUESTS=200 scripts/cf-rate-limit.sh`; edit the default in the script to make it permanent.
- Longer period or timeout, more rules, other characteristics (e.g. `ip.src` only, header, path): needs a paid plan (Pro or higher). Then add rules/fields in the `jq` body of the script.

## Test result (2026-12-07)

300 requests in 1.6 s against the landing: 212 x `200`, 88 x `429`. Service recovered after a pause.

## Hosts (issue #148)

Free Cloudflare certificate covers `*.agprastyo.com` only, so new hosts are one level (`app-lokakas`, not `app.lokakas`).

| Role | Env | Old host | New host |
| --- | --- | --- | --- |
| Landing | production | `kasir.agprastyo.com` | `lokakas.agprastyo.com` |
| Web | production | `app-kasir.agprastyo.com` | `app-lokakas.agprastyo.com` |
| API | production | `api-kasir.agprastyo.com` | `api-lokakas.agprastyo.com` |
| Landing | staging | `staging-kasir.agprastyo.com` | `staging-lokakas.agprastyo.com` |
| Web | staging | `staging-app-kasir.agprastyo.com` | `staging-app-lokakas.agprastyo.com` |
| API | staging | `staging-api-kasir.agprastyo.com` | `staging-api-lokakas.agprastyo.com` |

Stage 1: both hosts were routed side by side in `*/wrangler.jsonc`, and API `CORS_ORIGIN` (also Better Auth `trustedOrigins`) listed old and new web origins. Production is now lokakas only (see Redirects); staging still lists both. Worker names (`pos-kasir-*`), DB names and the Midtrans notification URL stay unchanged; landing `canonical`/`hreflang`/`og:url` now use `lokakas.agprastyo.com`.

Login on the new web host does not depend on the old one: the web Worker proxies `/api/*` to the API through a service binding, so the session cookie belongs to the web host that served the request.

Cutover notes:

1. Deploy, then test both hosts (login, checkout, WebSocket) on staging, then prod.
2. Re-run `scripts/cf-rate-limit.sh` live so the rule covers the new hosts (the PUT replaces the single rule).
3. Add the new staging hosts to the Cloudflare Access application; change Midtrans notification URL only if the API host changes.
4. When stable, redirect old hosts with 301 via Cloudflare Redirect Rule (not a Worker) and switch landing `canonical`/`hreflang`/`og:url` to the new host.
5. Remove old routes from `wrangler.jsonc` only with owner approval (done for production, see Redirects).

## Redirects (issue #213)

Old production hosts (`kasir`, `app-kasir`, `api-kasir`) are redirect-only. Owner approved removal on 2026-12-10; the Worker custom domains were removed in Cloudflare and the prod patterns are gone from `*/wrangler.jsonc` and prod `CORS_ORIGIN`, so a prod deploy does not re-attach them. Staging old hosts stay until the owner decides.

Rules live in `scripts/cf-redirects.sh` (zone `agprastyo.com`, phase `http_request_dynamic_redirect`):

| Old host | New host | Status |
| --- | --- | --- |
| `kasir.agprastyo.com` | `lokakas.agprastyo.com` | `301` |
| `app-kasir.agprastyo.com` | `app-lokakas.agprastyo.com` | `301` |
| `api-kasir.agprastyo.com` | `api-lokakas.agprastyo.com` | `308` (keeps POST) |

Path and query string are preserved. Each old host also needs a proxied `AAAA 100::` DNS record, otherwise the request never reaches the redirect rule; the script ensures them.

```sh
scripts/cf-redirects.sh          # dry-run: prints the PUT body (live diff base if the env vars below are set)
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ZONE_ID=... scripts/cf-redirects.sh --apply
```

`--apply` GETs the entrypoint, drops any rule matching the 3 old hosts, keeps other rules (ids stripped), appends ours and PUTs the whole list, then creates or fixes the DNS records. Re-running changes nothing. A non-AAAA record on an old host aborts the script (fix by hand). The token needs Zone > Single Redirect/Rulesets Edit and DNS Edit.

Guard: `scripts/check-old-prod-hosts.sh` (CI - API) fails if any wrangler config names an old prod host.

Rollback: re-attach the old host to its Worker (add the `custom_domain` route back in the prod wrangler env and deploy, or Workers > Settings > Domains in the dashboard), then delete that host's rule from the redirect ruleset (dashboard Rules > Redirect Rules, or edit `REDIRECTS` in the script and `--apply`). Cloudflare replaces the placeholder `AAAA 100::` record when attaching a custom domain; if it refuses, delete the record first.

## Login protection (issue #281)

The zone rule above is the only one the Free plan allows, so login is protected inside the Worker. Middleware: `api/src/middleware/loginGuard.ts`, mounted only on `POST /api/auth/sign-in/email`.

| Layer | Behaviour |
| --- | --- |
| Rate limit | Workers rate limiting binding `LOGIN_LIMITER` (`api/wrangler.jsonc`, all envs): 10 per 60 s, key = `CF-Connecting-IP`. 11th attempt: `429` error envelope with `Retry-After: 60`. Approximate and per Cloudflare location. Limiter missing or broken: request allowed, error logged (fail open, same as `RATE_LIMITER`). |
| Turnstile | Token read from header `cf-turnstile-response`, verified with `https://challenges.cloudflare.com/turnstile/v0/siteverify` and `TURNSTILE_SECRET`. siteverify call times out after 3 s. Secret unset: check skipped (self-host, local dev). Secret set and token missing, invalid, siteverify unreachable, timed out or answering a non-JSON body: `403` (fail closed). |

Order: limiter first (also counts bot attempts), then Turnstile, then Better Auth. Tests: `api/test/loginGuard.test.ts`, PNTC `AUTH-P06`..`AUTH-P08`, `AUTH-N11`..`AUTH-N14`.

### Set the secret

Worker secret, never in `wrangler.jsonc` or git:

```sh
cd api
wrangler secret put TURNSTILE_SECRET --env staging      # prompts for the value
wrangler secret put TURNSTILE_SECRET --env production
```

Removing the secret (`wrangler secret delete TURNSTILE_SECRET --env <env>`) turns verification off again. Turn it on only together with the web widget that sends `cf-turnstile-response`, otherwise every login gets `403`.

### Web widget (issue #282)

`web/src/components/TurnstileWidget.tsx` loads `https://challenges.cloudflare.com/turnstile/v0/api.js` by script tag, only on the login page and only when the build has `VITE_TURNSTILE_SITE_KEY` (public sitekey, build-time Vite variable, see `web/.env.example`; set it in the web build step of the deploy workflow). Key unset: no widget, no script, no header (self-host, dev, e2e). Key set: submit stays disabled until the widget gives a token, the token goes out in header `cf-turnstile-response`, and the widget is reset after every failed attempt (tokens are single use). `403` shows "verification failed" (only when the site key is set), `429` shows "too many attempts" plus the `Retry-After` seconds (`auth.turnstile_failed`, `auth.too_many_attempts*` in the locale files). Tests: `web/tests/e2e/turnstile.spec.ts` (widget script mocked), PNTC `AUTH-P09`..`AUTH-P11`, `AUTH-N15`..`AUTH-N20`.

Rollout order (per environment, staging first):

1. Set the GitHub environment variable `TURNSTILE_SITE_KEY` (repo Settings, Environments, `staging` / `production`, Variables), then redeploy web. Changing a variable does not trigger a deploy: run workflow `Deploy to Cloudflare` by hand (Actions, Run workflow, input `environment` = `staging` or `production`; staging from `master`; production also deploys on a pushed `v*` tag). Confirm the login page shows the widget before step 2. `.github/workflows/deploy-cloudflare.yml` passes it to the web build as `VITE_TURNSTILE_SITE_KEY`; the `deploy-web` job runs in the target environment, so each environment reads its own value. Unset = empty = no widget.
2. Then `wrangler secret put TURNSTILE_SECRET --env <env>` on the API worker.

Never set the secret before the web build carries the site key, otherwise every login gets `403`. Staging may use the dummy keys: sitekey `1x00000000000000000000AA` with secret `1x0000000000000000000000000000000AA`.

### Cloudflare dummy keys (staging, e2e)

Official Turnstile test keys (always the same result, no real challenge):

| Sitekey (web) | Result |
| --- | --- |
| `1x00000000000000000000AA` | always passes |
| `2x00000000000000000000AB` | always blocks |
| `3x00000000000000000000FF` | forces an interactive challenge |

| Secret (`TURNSTILE_SECRET`) | Result |
| --- | --- |
| `1x0000000000000000000000000000000AA` | always passes |
| `2x0000000000000000000000000000000AA` | always fails |
| `3x0000000000000000000000000000000AA` | yields "token already spent" error |

The `1x...AA` secret accepts any token (the dummy sitekey widget issues `XXXX.DUMMY.TOKEN.XXXX`), `2x...AA` always fails verification, `3x...AA` always answers "token already spent". Never use dummy keys in production.

## Bot Fight Mode during CI smoke (issue #453)

Bot Fight Mode (BFM, Free plan) challenges GitHub runner IPs, and WAF custom rules cannot skip it. The smoke jobs in `.github/workflows/deploy-cloudflare.yml` therefore switch BFM OFF for the zone `agprastyo.com` and back ON afterwards (`scripts/cf-botfight.sh`). Threat model: BFM is zone-wide, so for about 1-2 minutes per deploy the production hostnames also lose BFM; rate limiting (`scripts/cf-rate-limit.sh`), Turnstile and the login limiter stay active. The token `CF_BOTFIGHT_TOKEN` is limited to `Zone > Bot Management > Edit` on this one zone; if it leaks, an attacker can toggle bot settings but not touch DNS, WAF or Workers. Setup, manual restore and rollback: `docs/operations.md` (Post-deploy smoke tests). Follow-up: move the secret to an environment with required reviewers.

## Bearer tokens for native clients (issue #507)

Native clients (LokaKas Android) sign in with `POST /api/auth/sign-in/email` (same `loginGuard`: rate limit and Turnstile) and read the session token from the response header `set-auth-token`. Later calls send `Authorization: Bearer <token>`. The Better Auth `bearer()` plugin (`api/src/lib/betterAuth.ts`) turns that header into the session cookie before `getSession`, so `requireAuth`, the active check and `requirePermission` run unchanged for bearer and cookie sessions alike. Missing, malformed, tampered, expired or signed-out (revoked) tokens answer `401`.

- `bearer({ requireSignature: true })`: only the signed token from `set-auth-token` is accepted. The raw session token stored in the DB (and returned by `list-sessions`) is rejected with `401`; without the option the plugin signs a bare token itself and would accept it.
- `set-auth-token` is only added to responses that set a session cookie: sign-in, sign-up, and a `get-session` that refreshes a session older than 1 day (same token value again). Never on failed sign-in or ordinary calls. The token is the signed session cookie value: store it in secure storage and never log it.
- Cookie auth for the web is unchanged.
- CORS is unchanged: `Authorization` was already in `allowHeaders`. Native clients send no `Origin`, so CORS does not apply to them; the Hono `cors` middleware overwrites the plugin's `Access-Control-Expose-Headers` (response carries only `Retry-After`), so a browser cannot read `set-auth-token` cross-origin; add it to `exposeHeaders` in `api/src/app.ts` if a browser client ever needs it.

Tests: `api/test/bearer-auth.test.ts`, PNTC `AUTH-P23`, `AUTH-P24`, `AUTH-N40`..`AUTH-N46`.

## Google sign-in for native clients (issue #520)

`POST /api/auth/sign-in/social` with `{"provider":"google","idToken":{"token":"<Google ID token>"}}` answers like email sign-in: session in the body, signed token in `set-auth-token` (see above). Only the ID-token path is used; the redirect/callback OAuth flow is not set up (no client secret).

| Rule | Behaviour |
| --- | --- |
| Off by default | `GOOGLE_CLIENT_ID` unset: no Google provider, the route answers `404` and Google is never contacted. Set it to the **Web** OAuth client ID (the Android client only supplies the token; the Web client ID must be its `aud`). Not in `wrangler.jsonc`: set it as a Worker secret (`wrangler secret put GOOGLE_CLIENT_ID --env <env>`), an unrelated `wrangler deploy` then keeps it |
| Token checks (library) | RS256 only, signature against Google's JWKS, `iss` = `https://accounts.google.com` or `accounts.google.com`, `aud` = `GOOGLE_CLIENT_ID`, `exp`, `iat` not older than 1 h, required claims `iss sub aud exp iat`, 30 s clock tolerance |
| `email_verified` | Must be `true` on every Google sign-in (our `user.validateUserInfo`), else `403` |
| Existing users only | `disableSignUp: true` on the provider: unknown email is `401`, no row is written; `requestSignUp` in the body does not override it. Users stay admin-created |
| Linking | An existing email/password user gets a `google` account row on first sign-in only when Google `email_verified` is true, the emails match and the local `user.email_verified` is true (`create-admin` and `POST /users` set it). A user already linked to one Google `sub` is never linked to a second one (`403`). These checks (and `is_active`) live in `user.validateUserInfo`, which only runs on `POST /sign-in/social`; that is why that is the only social/account route served |
| Deactivated user | `is_active = 0` is rejected before a session is created (`403`, no `set-auth-token`). A Bearer issued earlier is cut by `requireAuth` (`403`), same as email |
| Rate limit | `loginRateLimit` in `api/src/middleware/loginGuard.ts`: the same `LOGIN_LIMITER` bucket as email sign-in (10 / 60 s per `CF-Connecting-IP`), checked before the token. No Turnstile: a native client cannot solve it, the Google signature is the proof |
| ID token required | A body without `idToken.token` is `400` (no redirect flow: it would need a client secret). Nothing is audited for this `400` (no `LOGIN_FAILED` row): the request never reaches token validation |
| Closed routes | The `/api/auth/*` guard in `api/src/app.ts` answers `404` for `POST /link-social`, `/unlink-account`, `/get-access-token`, `/refresh-token`, `GET /account-info` and `/callback/*` (list `BLOCKED_AUTH_PATHS` in `betterAuth.ts`), with or without a session. `/link-social` skips `validateUserInfo`, so leaving it open would bypass the checks above. A test enumerates every Better Auth route (`createAuth(env).api`) and fails on one that is not classified, so a library upgrade cannot add a route silently. The test compares the HTTP methods per path too, so a new method on a served path fails it as well. It is the real gate for new library routes |
| Stored tokens | The Google ID token, access and refresh token are never written to `account` (`databaseHooks.account.create.before` nulls them, `updateAccountOnSignIn: false`) |
| Email change / offboarding | A Google link is bound to the Google `sub`, not the email: changing a user's email (`PUT /users/:id`) keeps the link and it keeps signing in. To offboard someone, set `is_active = 0` |
| Replay / nonce | No `nonce` is checked: the native app cannot send one yet. A captured ID token can be replayed until it expires (Google's `exp`, `iat` max age 1 h), and the rate limit above is the only brake. Add a nonce when the app can send it |
| Audit | `LOGIN_SUCCESS` on success; `LOGIN_FAILED` on `401` and, for this route, also on `403` (unverified email, inactive user, second Google subject). Tokens are never logged |

### Account routes that touch Google rows (issue #532)

Observed behaviour, locked by a test in `api/test/google-signin.test.ts`; it is not changed here.

- `GET /api/auth/list-accounts` needs a session (`401` without). It returns only the caller's own account rows, each as `id`, `accountId`, `providerId`, `userId`, `scopes`, `createdAt`, `updatedAt`. For a Google row `accountId` is the Google `sub`, `providerId` is `google`. No password hash and no tokens are returned (tokens are never stored, see above). The `sub` is therefore visible to its owner only; no route returns another user's rows. It is an identifier, not a credential: signing in still needs a valid Google ID token signed for our client ID.
- `POST /api/auth/update-user` needs a session. It edits the caller's own profile fields only; `roleId` is refused (`400` `FIELD_NOT_ALLOWED`) and `email` is refused (`400` `EMAIL_CAN_NOT_BE_UPDATED`). `isActive` is declared `input: false`, so the library skips it silently instead of refusing it (a body with only `isActive` is `400` "No fields to update", a body with `name` too is not rejected for it): it is ignored or refused, never stored, and the test checks `user.is_active` stays `1`. It does not touch account rows.
- `POST /api/auth/delete-user` needs a session but the library option is not enabled, so it answers `404` and deletes nothing. Users are removed through the admin API.
- Status: intentional for now (owner-only exposure of an identifier the user's own Google account already has). Options if the owner wants less: keep, mask `accountId` for non-credential rows, or add `/list-accounts` to `BLOCKED_AUTH_PATHS` (the web client does not call it; confirm for the native app). Decision pending.

Android: needs an Android OAuth client (`com.agprastyo.lokakas` + keystore SHA-1) in the same Google Cloud project, and the app requests the ID token for the **Web** client ID. Step-by-step setup, smoke test, rollback and troubleshooting: [google-signin-setup.md](google-signin-setup.md). Tests: `api/test/google-signin.test.ts`, PNTC `AUTH-P27`..`AUTH-P29`, `AUTH-N55`..`AUTH-N67`.
