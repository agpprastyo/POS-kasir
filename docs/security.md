# Security: Cloudflare rate limit

Production rate limit for zone `agprastyo.com`, kept in `scripts/cf-rate-limit.sh`.
Live rule: ruleset `2d380ad5c4df482d95fd7391443c9297`, rule `61c85ab45d994a5d9713ce19cb2e1bc5`.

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

Stage 1 (this repo): both hosts are routed side by side in `*/wrangler.jsonc`, and API `CORS_ORIGIN` (also Better Auth `trustedOrigins`) lists old and new web origins. Worker names (`pos-kasir-*`), DB names, landing `canonical`/`hreflang`/`og:url` and the Midtrans notification URL stay unchanged.

Login on the new web host does not depend on the old one: the web Worker proxies `/api/*` to the API through a service binding, so the session cookie belongs to the web host that served the request.

Cutover notes:

1. Deploy, then test both hosts (login, checkout, WebSocket) on staging, then prod.
2. Re-run `scripts/cf-rate-limit.sh` live so the rule covers the new hosts (the PUT replaces the single rule).
3. Add the new staging hosts to the Cloudflare Access application; change Midtrans notification URL only if the API host changes.
4. When stable, redirect old hosts with 301 via Cloudflare Redirect Rule (not a Worker) and switch landing `canonical`/`hreflang`/`og:url` to the new host.
5. Remove old routes from `wrangler.jsonc` only with owner approval.
