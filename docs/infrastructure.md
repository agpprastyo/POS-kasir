# Infrastructure inventory

Refs #488. One list of every Cloudflare and GitHub resource LokaKas uses, what creates it, and what stays manual. Used as the checklist by the staging/prod rebuild and rollout runbooks (#483-#485).

Sources: `api/wrangler.jsonc`, `web/wrangler.jsonc`, `landing/wrangler.jsonc`, `scripts/*`, `.github/workflows/*`, [operations.md](operations.md), [security.md](security.md), [backup-restore.md](backup-restore.md), [self-host.md](self-host.md). Nothing here is read from the live account. Rows whose live state is not in the repo say `verify live`; see [Verify live](#verify-live). No secret values and no IDs are listed; look IDs up in the wrangler files.

Zone: `agprastyo.com` (Cloudflare Free plan, per [operations.md](operations.md)). Cloudflare account ID: never in the repo (GitHub secret `CLOUDFLARE_ACCOUNT_ID`).

## How things get created

| Created by | What |
| --- | --- |
| `wrangler deploy --env <env>` (workflow `deploy-cloudflare.yml`) | Workers, custom domain routes (and their DNS records), cron triggers, Durable Object class (migration tag `v1`), rate limiting bindings, `vars` |
| `wrangler d1 migrations apply` (same workflow, before the API deploy) | D1 schema from `api/drizzle/` |
| `scripts/cf-*.sh` (run by hand, or `cf-botfight.sh` from CI) | Zone rules, redirects, alert policy, Bot Fight Mode toggle |
| `npm run setup -- --env <env>` in `api/` (idempotent; also applies remote migrations and prompts for the Worker secrets) | D1 databases, KV namespaces, R2 buckets, Worker secrets `BETTER_AUTH_SECRET`, `BACKUP_PASSPHRASE`, optional Midtrans |
| Dashboard or `wrangler` CLI, by hand | Cloudflare Access, API tokens, other Worker secrets, GitHub secrets/variables/environments |

Deploy does not create D1, KV or R2: they must exist first. `npm run setup` creates them and writes their IDs into the wrangler file.

## Cloudflare resources

Workers (`web` reaches `api` through the service binding `API`; staging web points to `pos-kasir-api-staging`).

| Resource | Env | Name | Defined in | Manual step |
| --- | --- | --- | --- | --- |
| Worker API | staging | `pos-kasir-api-staging` | `api/wrangler.jsonc` `env.staging` | none |
| Worker API | production | `pos-kasir-api` | `api/wrangler.jsonc` `env.production` | none |
| Worker web | staging | `pos-kasir-web-staging` | `web/wrangler.jsonc` `env.staging` | none |
| Worker web | production | `pos-kasir-web` | `web/wrangler.jsonc` `env.production` | none. First deploy on a new account: web job fails until the API Worker exists, re-run it ([self-host.md](self-host.md) section 2 step 5) |
| Worker landing | staging | `pos-kasir-landing-staging` | `landing/wrangler.jsonc` `env.staging` | none |
| Worker landing | production | `pos-kasir-landing` | `landing/wrangler.jsonc` `env.production` | none |
| Worker secrets (API only): `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_IS_PRODUCTION`, `TURNSTILE_SECRET`, `GOOGLE_CLIENT_ID`, `BACKUP_PASSPHRASE` | staging, production | n/a | `api/src/types.ts` (names only) | `wrangler secret put <name> --env <env>` or dashboard. Required: `BETTER_AUTH_SECRET`, `BACKUP_PASSPHRASE`. Optional: `GOOGLE_CLIENT_ID` (Web OAuth client ID, not secret but set as a secret so `wrangler deploy` keeps it; unset = Google sign-in off, see [security.md](security.md); setup steps in [google-signin-setup.md](google-signin-setup.md)). Which are set live: verify live |

Storage and state (API Worker bindings).

| Resource | Env | Name | Defined in | Manual step |
| --- | --- | --- | --- | --- |
| D1 (`DB`) | staging | `pos-kasir-db-staging` | `api/wrangler.jsonc` `env.staging.d1_databases` | `cd api && npm run setup -- --env staging` creates it and writes `database_id` ([self-host.md](self-host.md)) |
| D1 (`DB`) | production | `pos-kasir-db-prod` | `api/wrangler.jsonc` `env.production.d1_databases` | same |
| KV (`KV`) | staging, production | namespace title not in repo, only `id` | `api/wrangler.jsonc` `env.*.kv_namespaces` | same script creates it (title `pos-kasir-kv-<env>`) and writes `id` |
| R2 (`R2`, assets and backups) | staging | `pos-kasir-assets-staging` | `api/wrangler.jsonc` `env.staging.r2_buckets` | same script creates it |
| R2 (`R2`, assets and backups) | production | `pos-kasir-assets-prod` | `api/wrangler.jsonc` `env.production.r2_buckets` | same script creates it |
| Durable Object `ORDER_SYNC_DO` (class `OrderSyncDO`, SQLite) | staging, production | per Worker | `api/wrangler.jsonc` `durable_objects` + `migrations` (tag `v1`) | none |
| Cron trigger `0 19 * * *` (daily D1 backup to R2, 02:00 WIB) | staging, production | per Worker | `api/wrangler.jsonc` `env.*.triggers.crons` | none. Needs Worker secret `BACKUP_PASSPHRASE` |
| Rate limiting bindings `RATE_LIMITER` (120/60 s), `LOGIN_LIMITER` (10/60 s) | staging, production | namespace IDs `1002`/`1012` (staging), `1003`/`1013` (prod) | `api/wrangler.jsonc` `env.*.ratelimits` | none |

The bucket is shared: product images, logos and `backups/daily|weekly|monthly/` objects (see [backup-restore.md](backup-restore.md)). `backups/*` is never served publicly.

The top-level (no `--env`) config of `api` and `web` is for local dev: all-zero placeholder D1/KV IDs, `RATE_LIMITER`/`LOGIN_LIMITER` namespaces `1001`/`1011`, bucket `pos-kasir-assets`, and the web service binding to `pos-kasir-api`. CI always passes `--env`. (Landing top level repeats the production route.)

Domains and zone rules (zone `agprastyo.com`).

| Resource | Env | Name | Defined in | Manual step |
| --- | --- | --- | --- | --- |
| Custom domain, API | production | `api-lokakas.agprastyo.com` | `api/wrangler.jsonc` `env.production.routes` | none (created on deploy) |
| Custom domain, API | staging | `staging-api-kasir.agprastyo.com`, `staging-api-lokakas.agprastyo.com` | `api/wrangler.jsonc` `env.staging.routes` | none |
| Custom domain, web | production | `app-lokakas.agprastyo.com` | `web/wrangler.jsonc` `env.production.routes` | none |
| Custom domain, web | staging | `staging-app-kasir.agprastyo.com`, `staging-app-lokakas.agprastyo.com` | `web/wrangler.jsonc` `env.staging.routes` | none |
| Custom domain, landing | production | `lokakas.agprastyo.com` | `landing/wrangler.jsonc` (top level and `env.production`) | none |
| Custom domain, landing | staging | `staging-kasir.agprastyo.com`, `staging-lokakas.agprastyo.com` | `landing/wrangler.jsonc` `env.staging.routes` | none |
| Redirect rules (3), old prod hosts to new: `kasir`→`lokakas` 301, `app-kasir`→`app-lokakas` 301, `api-kasir`→`api-lokakas` 308 | production | phase `http_request_dynamic_redirect` | `scripts/cf-redirects.sh` | Run `scripts/cf-redirects.sh --apply` (dry-run by default) |
| Proxied `AAAA 100::` DNS record per old host (`kasir`, `app-kasir`, `api-kasir`) | production | old hosts | `scripts/cf-redirects.sh` (created/fixed by `--apply`) | same run. A non-AAAA record on an old host aborts the script: fix by hand |
| Rate limit rule `prod abuse limit` (100 req / 10 s per colo+IP, block, covers old and new prod hosts) | production | phase `http_ratelimit` | `scripts/cf-rate-limit.sh` | Run `scripts/cf-rate-limit.sh` by hand. PUT replaces every other rule in that phase. Free plan allows 1 rule |
| Alert policy `pos-kasir 5xx errors` (Notifications, email, more than 5 x 5xx in 5 min; prod sets `ALERT_HOST_SUFFIX=lokakas.agprastyo.com`) | production | account level | `scripts/cf-alerts.sh` | Run `bash scripts/cf-alerts.sh --apply` by hand; `ALERT_EMAIL` is not in the repo |
| Bot Fight Mode (zone setting, ON by default; CI switches it OFF around smoke jobs and back ON) | zone-wide | `fight_mode` | `scripts/cf-botfight.sh`, jobs in `deploy-cloudflare.yml` | Create token `CF_BOTFIGHT_TOKEN` and store it as a GitHub secret; manual restore steps in [operations.md](operations.md). Initial ON state: verify live |
| Cloudflare Access (staging app/API hosts, service token for smoke and bench) | staging | application and policy names not in repo | dashboard only (Zero Trust) | Create application and policy, create service token, store `CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET` in GitHub. After adding a staging host, add it to the application too. Covered hosts: verify live |
| Turnstile widget (site key public, secret is a Worker secret) | staging, production | widget name not in repo | dashboard only | Create widget; site key to GitHub variable `TURNSTILE_SITE_KEY`, secret to Worker secret `TURNSTILE_SECRET` (order in [security.md](security.md)) |

Old staging hosts (`staging-kasir`, `staging-app-kasir`, `staging-api-kasir`) are still routed to the staging Workers; old production hosts are redirect-only ([security.md](security.md)).

The Free-plan certificate covers `*.agprastyo.com` only, so every host is one level deep.

## GitHub resources (names only)

Environments `staging` and `production` are referenced by `deploy-cloudflare.yml` and `backup-d1.yml` (`environment:`). Repo-level secrets also work for both. Whether each secret is set at repo or environment level: verify live.

| Secret / variable | Used by | Purpose | Manual step |
| --- | --- | --- | --- |
| secret `CLOUDFLARE_API_TOKEN` | `deploy-cloudflare.yml`, `backup-d1.yml` | wrangler deploy, D1 migrate and export | Create token, add secret |
| secret `CLOUDFLARE_ACCOUNT_ID` | same | wrangler account | Add secret |
| secret `BACKUP_PASSPHRASE` | `backup-d1.yml` | encrypts the manual D1 export (not the Worker cron backup, which uses the Worker secret of the same name) | Add secret |
| secret `CF_BOTFIGHT_TOKEN` | smoke jobs in `deploy-cloudflare.yml` | Bot Fight Mode toggle. Unset: toggle skipped with a warning | Create token, add secret |
| secrets `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` | `smoke-staging` | Cloudflare Access service token. Unset: staging smoke skipped with a warning | Create token in Zero Trust, add secrets |
| secrets `E2E_ADMIN_PASSWORD`, `E2E_MANAGER_PASSWORD`, `E2E_CASHIER_PASSWORD` | smoke jobs | demo passwords if rotated. `E2E_ADMIN_PASSWORD` unset: production smoke skipped with a warning | Add on the matching environment |
| variable `TURNSTILE_SITE_KEY` | `deploy-web` job | build-time public site key (`VITE_TURNSTILE_SITE_KEY`). Unset: no widget | Add per environment, then run the deploy workflow by hand |

`ci-*.yml`, `release.yml`, `label-pr.yml` and `pr-title.yml` reference no custom secrets.

## API token scopes per use

| Token | Used for | Scope | Where it lives |
| --- | --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | CI deploy, D1 migrate/export | Template *Edit Cloudflare Workers* plus D1, KV, R2 ([self-host.md](self-host.md)). Workers-only: no zone WAF | GitHub secret |
| `CF_BOTFIGHT_TOKEN` | `cf-botfight.sh` in CI | `Zone > Bot Management > Edit`, only zone `agprastyo.com`, TTL >= 1 year. Renew before expiry | GitHub secret |
| `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ZONE_ID` (local env, not the CI token) | `cf-rate-limit.sh` | `Zone > Zone WAF > Edit` | Owner's shell, never committed |
| `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ZONE_ID` (local env) | `cf-redirects.sh --apply` | Zone Single Redirect / Rulesets Edit, plus DNS Edit | Owner's shell |
| `CF_API_TOKEN` + `CF_ACCOUNT_ID` + `ALERT_EMAIL` (local env) | `cf-alerts.sh --apply` | `Account > Notifications > Edit` | Owner's shell |
| Access service token (`CF_ACCESS_CLIENT_ID`/`_SECRET`) | staging smoke, `scripts/bench-api.ts` | Service Auth action on the staging Access policy. Not a Cloudflare API token | GitHub secrets |

The CI token deliberately has no zone scope; zone changes are manual runs of the scripts above. `cf-botfight.sh` is the one zone write from CI and has its own single-permission token.

## Verify live

Not checked by this file. Read-only commands for a drift check (need an API token with read access; never paste output containing IDs or secrets into the repo):

```sh
cd api
npx wrangler d1 list
npx wrangler kv namespace list
npx wrangler r2 bucket list
npx wrangler deployments list --env production    # also --env staging
npx wrangler secret list --env production         # names only; also --env staging
```

Compare the names with the tables above. For zone rules, alerts, Access, Turnstile and Bot Fight Mode, open the dashboard (or `GET` the same endpoints the scripts use; the scripts' default mode is a dry-run that changes nothing).

## Decision: no Terraform / Pulumi

Decided: do not adopt Terraform or Pulumi.

Why: one Cloudflare account, one zone, three Workers. Wrangler files already define the Workers, routes, crons, D1/KV/R2 bindings, Durable Object and rate limiting bindings; the remaining zone settings are covered by four small idempotent scripts and this inventory. IaC would add state storage, a provider, a token with wide scope in CI, and a second source of truth next to `wrangler.jsonc`, for about a dozen manual steps.

Cost accepted: D1/KV/R2 creation, Access, Turnstile, tokens and GitHub secrets stay manual, and drift is found by hand ([Verify live](#verify-live)).

Revisit when any of these happens:

- more than one zone or account (for example a second tenant or region);
- drift between this file and the live account causes an incident or a failed rebuild;
- the manual list above grows enough that the checklist is no longer reliable.

When the table changes (new binding, route, script or secret), update this file in the same PR.
