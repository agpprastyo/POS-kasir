# Operations: error logs and alerts

Refs #245. Covers the production API Worker (`api/`). Rate limit and edge rules: [security.md](security.md).

Resource inventory and manual steps: [infrastructure.md](infrastructure.md).

## Read logs

Workers Logs is on (`observability.enabled` in `api/wrangler.jsonc`, sampling 100%).

1. Cloudflare dashboard > Workers & Pages > the API Worker > Observability > Logs.
2. Search `"level":"error"` (or filter on the `level` field). Narrow with `path`, `status`, `name`.
3. Match a user report: ask for the `cf-ray` value (response header) and search it; it is the `requestId`.

Every unhandled error is one JSON line from `app.onError` (`api/src/index.ts`):

```json
{"level":"error","requestId":"8f3c…-SIN","method":"POST","path":"/api/v1/orders","status":500,"name":"TypeError","message":"…"}
```

Never logged: query string, request body, headers, cookies, user data. Clients only get the generic `Internal server error` 500. Keep it that way when adding logs.

## Alert thresholds

Created by `scripts/cf-alerts.sh` as a Cloudflare Notification policy (`custom_analytics`, SQL API dataset `events.httpRequests`), emailed to the owner:

| Policy | Fires when | Env to tune |
| --- | --- | --- |
| `pos-kasir 5xx errors` | more than 5 responses with status >= 500 in 5 min | `ALERT_5XX_COUNT`, `ALERT_HOST_SUFFIX` |

By default (`ALERT_HOST_SUFFIX` empty) counts cover the whole account (all zones). Prod sets `ALERT_HOST_SUFFIX=lokakas.id`, which adds `AND clientRequestHttpHost LIKE '%lokakas.id'` to the query. The field name is `clientRequestHttpHost`; the `HTTPHost` spelling gives HTTP 400 on PUT.

The SQL cannot be tested offline: the dry-run only prints the body, and only Cloudflare validates the query on `--apply`. `bash scripts/cf-alerts.test.sh` checks the create/update flow with a mocked `curl`, not the SQL.

The live 5xx alert already exists (policy name `pos-kasir 5xx errors`). The z-score spike alert is not supported by the script: the Cloudflare API rejects its trigger value/operator (error 17501).

## Run the script

Token: Account > Notifications > Edit. Never commit it.

```sh
export CF_API_TOKEN=...
export CF_ACCOUNT_ID=...
export ALERT_EMAIL=owner@example.com
export ALERT_HOST_SUFFIX=lokakas.id   # prod; leave unset for account-wide
bash scripts/cf-alerts.sh            # dry-run (default): prints bodies, sends nothing
bash scripts/cf-alerts.sh --apply    # GET policies, then POST (new) or PUT (name exists)
```

Idempotent: existing policies are matched by name and updated in place with PUT, so re-running never duplicates and brings the live policy back to the script body. Run with `bash` (not `sh`). Exit is non-zero when Cloudflare returns `success` != true. Requires `curl` and `jq`.

> **Status:** applied. The query goes in `filters.selectors`; if `--apply` is rejected, check the error and compare with a monitor created in the dashboard (Alerts > Monitors).

## Runbook: alert received

1. Open Workers Logs, search `"level":"error"` for the alert window. Group by `path` and `name`.
2. One path or `name` dominates: read `message`, check the last deploy (`wrangler deployments list`, GitHub Actions). Recent deploy is the cause: roll back (`wrangler rollback`).
3. Errors across all paths: check D1 / KV status and https://www.cloudflarestatus.com, then `GET /healthz` (503 means D1 or KV unreachable).
4. Spike from one `cf-ray` colo or IP only: likely abuse, see rate limit in [security.md](security.md).
5. After the fix: confirm no new error lines for 15 min. Open an issue with `requestId`s, cause and fix.

## Database migrations (CI gates)

Refs #339. `.github/workflows/ci-api.yml` guards every migration in `api/drizzle/`:

- Drift: schema changes in `api/src/db/schema.ts` must ship a generated migration (`drizzle-kit generate` must produce no diff).
- Destructive scan: `scripts/check-drizzle-migrations.sh` rejects new `DROP TABLE` / `DROP COLUMN` / `DELETE FROM` etc. and edits to already-applied migrations. A deliberate destructive migration needs a `-- ci:allow-destructive <reason>` comment in the SQL file.
- Table-rebuild scan (#394): the same script rejects `PRAGMA foreign_keys` and `DROP TABLE` + `RENAME` patterns. D1 remote always enforces foreign keys and a migration cannot turn them off, so a rebuild of a referenced table fails there (as `0007_rbac` did, #376). A migration that rebuilds a table must carry `-- ci:fk-safe <reason>` explaining why it is safe with FKs ON. No existing migration (0000-0007) trips the scan, so none is annotated.
- Over-data test: `api/test/migration-over-data.test.ts` applies all migrations except the latest (per `api/drizzle/meta/_journal.json`), seeds representative rows (users, categories, products, orders + items, shifts, settings), applies the latest migration, and asserts the rows and key values survive with FK/NOT NULL constraints intact. The pool's D1 runs with `foreign_keys=ON` like production; the test asserts the pragma is `1` when the latest migration is applied (over seeded rows including a `session` child of `user`) and that `PRAGMA foreign_key_check` is empty afterwards. This replaces the one-off `scripts/check-migration-0007-fk.py` (removed). It runs as part of the normal API vitest suite and automatically covers each new latest migration.
- Money columns (#361): never rebuild `products` / `order_items` (D1 keeps `foreign_keys` ON, a table rebuild fails; see 0007 / #394). Change a column type with `ADD COLUMN x_new` + `UPDATE` + `DROP COLUMN x` + `RENAME COLUMN x_new TO x` (0008 does this for `cost_price` and `cost_price_at_sale`, rounding half away from zero). `drizzle-kit generate` proposes a rebuild for type changes: write the SQL by hand and keep the generated snapshot/journal.
- Rollback: D1 migrations are not reversed. To undo 0008 use D1 Time Travel (`npx wrangler d1 time-travel restore <db> --env production --timestamp=<unix-timestamp-before-deploy>`, see `docs/self-host.md`); it also rewinds migration state. A backup export (`docs/backup-restore.md`) is the fallback. The indexes are additive and harmless to leave.

### D1 Time Travel bookmark before destructive migrations (#611)

`deploy-cloudflare.yml` (job `deploy-api`, staging and production) runs the step `Record D1 Time Travel bookmark` right before `Apply D1 Migrations`. `scripts/pending-destructive-migrations.sh <db> <env>` lists the pending migrations (`wrangler d1 migrations list --remote`, read only) and prints those whose file in `api/drizzle/` has a `ci:allow-destructive` marker.

- None pending: the log says `no destructive migration pending`; the deploy goes on.
- One or more pending: the step runs `wrangler d1 time-travel info`, then prints the bookmark id, the migration names and the restore command to the job log and the run summary (`$GITHUB_STEP_SUMMARY`). If the bookmark cannot be read the step fails and migrations are not applied (no silent skip).
- Restore (rewinds the whole DB, including migration state, to that point): `npx wrangler d1 time-travel restore <db> --env <env> --bookmark=<id>`. The restore output prints an undo bookmark.
- Window: D1 Time Travel keeps up to 30 days of history on Workers Paid (7 on Free), so a bookmark is usable for that long; check the account plan. It is an id only: it exports no data and needs the Cloudflare token to use.
- Test the scan without wrangler: `sh scripts/pending-destructive-migrations.sh --self-test` (also runs in `ci-api.yml`).

## Oversized PRs (size/large)

Refs #386. `.github/workflows/label-pr.yml` counts additions + deletions of each PR, excluding lockfiles (`bun.lock`, `package-lock.json`), `api/drizzle/meta/*`, generated files (`*.gen.ts`, `*.generated.*`) and `docs/`. Above 800 lines it adds the `size/large` label and posts one comment (updated on re-push, never duplicated) suggesting a split per domain (migration / api / web) into sub-issues. The label and comment are removed when the PR drops to 800 or fewer. It is a non-blocking signal: the step never fails the check.

## Post-deploy smoke tests (issue #198)

The `Deploy to Cloudflare` workflow runs a Playwright smoke test after a deploy in the same environment (jobs `smoke-staging` / `smoke-production` in `.github/workflows/deploy-cloudflare.yml`, specs in `web/tests/smoke/`, config `web/playwright.smoke.config.ts`). Once enabled, a smoke failure turns the workflow run red and notifies like any failed run; traces/screenshots upload as the `smoke-*` artifact.

| Job | Spec | Checks | Writes |
| --- | --- | --- | --- |
| `smoke-staging` | `staging.spec.ts` | Login as admin, manager, cashier via UI; cashier cash checkout via UI; order in `GET /api/v1/orders`; stock drops by 1 and stock-history shows it (API + product page) | One `E2E-` product + one order (product deleted after; shift closed only if the smoke opened it) |
| `smoke-production` | `prod.spec.ts` | `lokakas.id`, `app.lokakas.id`, `api.lokakas.id/healthz` answer 200; login page shows the demo admin, the Turnstile gate keeps `Masuk` disabled until verified, and `GET /api/auth/get-session` answers 200 | Nothing (asserts zero non-GET `/api/v1/` requests) |

Production login completion itself is not asserted: the real Turnstile widget never completes in headless automation (verified 2026-12-13; a fake token gets `403`), so a full login is proven on staging, where the dummy Turnstile keys pass.

### Setup (one time, staging only)

Staging sits behind Cloudflare Access, so the job needs a service token:

1. Cloudflare dashboard > Zero Trust > Access > Service Auth: create a service token.
2. Add it to the Access application policy for the staging app host (Action `Service Auth`).
3. Store the values as GitHub secrets (repo Settings > Secrets, or the `staging` environment): `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`. This is the same token the API benchmark uses (`scripts/bench-api.ts`).
4. Optional: if the demo passwords were rotated, store `E2E_ADMIN_PASSWORD`, `E2E_MANAGER_PASSWORD`, `E2E_CASHIER_PASSWORD` secrets instead of the default `passwordrahasia`.

Until `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` exist, `smoke-staging` is skipped with a `::warning::` (the run stays green). Likewise `smoke-production` is skipped with a warning while the `E2E_ADMIN_PASSWORD` secret is empty (set it on the `production` environment to enable). With the secrets present, a smoke failure fails the run.

### Bot Fight Mode toggle (#453)

Zone `lokakas.id` (Free plan) has Bot Fight Mode (BFM) ON. It challenges GitHub runner IPs (Azure, dynamic) on `/api/auth/*`, so smoke login failed. BFM cannot be skipped by WAF custom rules or Page Rules on Free, and runner IPs cannot be allowlisted, so each smoke job switches BFM OFF around the Playwright step and restores ON afterwards (`scripts/cf-botfight.sh`, Cloudflare `GET`/`PUT /zones/{zone}/bot_management`, field `fight_mode`).

- Steps: `Bot Fight Mode OFF` (before Playwright) and `Bot Fight Mode restore ON` (`if: always()`, so it runs after failure or cancel). The script reads the state first; if BFM is already OFF at start (a previous run died before restore) it logs a `::warning::`, re-enables it, then turns it OFF for this run. Every change is read back and fails the step if it did not stick. `on` never reads first: it sends `fight_mode: true` up to 3 times (read-back each, `curl --max-time 30`), so restore works from any state. The script logs all other `bot_management` fields before and after, and `off` fails if the `PUT` changed any of them. If `scripts/cf-botfight.sh` is missing (deploy of an old ref / rollback), the step warns and skips.
- Race: `smoke-staging` and `smoke-production` share the zone, so both jobs use `concurrency: group: cf-bfm-toggle` (`cancel-in-progress: false`); one job's restore cannot re-enable BFM during the other's run. Ceiling: GitHub keeps one pending job per group, so a third queued run replaces the pending one.
- Exposure: BFM is a zone-wide setting, so while it is OFF (about 1-2 min per smoke job, hard cap `timeout-minutes: 15`) the production hostnames are unprotected by BFM too, not only staging. Custom WAF rules and rate limiting (`scripts/cf-rate-limit.sh`) stay active. See `docs/security.md`.
- Token setup (one time): Cloudflare dashboard > My Profile > API Tokens > Create custom token `lokakas-smoke-botfight`, permission `Zone > Bot Management > Edit` (only this one), zone resources `Include > Specific zone > lokakas.id` only, TTL >= 1 year. Store as repo secret `CF_BOTFIGHT_TOKEN` (Settings > Secrets and variables > Actions). The token can only change this zone's bot settings. Never print it; Actions masks it in logs. Renew before expiry.
- Bench job (#516): `.github/workflows/bench-api.yml` (`workflow_dispatch` only, no schedule) also switches BFM OFF around `scripts/bench-api.ts` (1 client, 30 iterations, 3 s delay), restore in an `if: always()` step. BFM stays OFF about 6 min per run (the real duration is in the job log between `Bot Fight Mode OFF` and `restore ON`; to be re-measured from the next run), much longer than a smoke job, so the production hostnames are unprotected by BFM for that window. It shares `concurrency: group: cf-bfm-toggle` with the smoke jobs, so toggles never overlap, but the pending-replacement ceiling applies: GitHub keeps one pending job per group, so a bench queued during a deploy can replace a pending smoke job (and vice versa). Dispatch the bench only when no deploy is running. No cron on purpose (an unattended window cannot be observed). Output is informational (latency numbers only, public repo).
- No secret: the toggle is skipped with a `::warning::` and smoke runs as before (it may be challenged).
- Manual restore (a run died and BFM is stuck OFF): Cloudflare dashboard > `lokakas.id` > Security > Bots > Bot Fight Mode ON, or `curl -X PUT -H "Authorization: Bearer $CF_BOTFIGHT_TOKEN" -H "Content-Type: application/json" -d '{"fight_mode":true}' https://api.cloudflare.com/client/v4/zones/31ec737ca7f898761d2881bf0a0373fd/bot_management`; check with `GET` on the same URL (`.result.fight_mode` is `true`). After OFF the script waits 20 s (`BFM_SETTLE`) for edge propagation. The next smoke run also self-heals it.
- Disable the feature: delete the secret `CF_BOTFIGHT_TOKEN` (smoke then runs with BFM ON, and may fail on challenges).

### Run locally

```sh
cd web
bunx playwright install chromium
# Staging (needs the Access token in env):
SMOKE_BASE_URL=https://staging-app.lokakas.id \
CF_ACCESS_CLIENT_ID=... CF_ACCESS_CLIENT_SECRET=... \
bun run test:smoke tests/smoke/staging.spec.ts
# Production (read-only):
SMOKE_BASE_URL=https://app.lokakas.id \
bun run test:smoke tests/smoke/prod.spec.ts
```

The staging spec refuses any host that is not `staging-*` or localhost, so `SMOKE_BASE_URL=http://localhost:5173` against a local dev stack (web + `wrangler dev` API) works for local verification.

### If the production smoke fails

Treat a red production smoke as a bad deploy until proven otherwise:

1. Open the failed run's `smoke-production-*` artifact (trace/screenshot) and check which check failed.
2. Roll back manually in each worker directory: `npx wrangler rollback --env production` (previous version by default; pass a version id to pick one). D1 migrations are not rolled back by this.
3. Confirm `GET https://api.lokakas.id/healthz` and the login page again, then re-run the deploy workflow or fix forward.

## Environment branch policy (#567)

Only trusted refs may use the `staging` and `production` environments. Without a policy, anyone with write access can `workflow_dispatch` a branch with an edited workflow and read the environment secrets (`CF_ACCESS_*`, `E2E_ADMIN_PASSWORD`).

- `staging`: `master` only.
- `production`: `master` branch + `v*` tags (tag push deploys production; dispatch from a tag is allowed).
- Affected jobs: `deploy-cloudflare.yml` (deploy-api/web/landing, smoke-*), `bench-api.yml`, `backup-d1.yml`. Dispatch them from `master` (or a `v*` tag for production); a feature-branch dispatch fails with "Branch is not allowed to deploy".

Apply (repo admin; `PUT` replaces the environment settings, so no reviewers or wait timers are set):

```sh
R=repos/agpprastyo/lokakas/environments
gh api -X PUT $R/staging -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST $R/staging/deployment-branch-policies -f name=master -f type=branch
gh api -X PUT $R/production -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
gh api -X POST $R/production/deployment-branch-policies -f name=master -f type=branch
gh api -X POST $R/production/deployment-branch-policies -f name='v*' -f type=tag
```

Verify:

```sh
gh api $R/staging --jq .deployment_branch_policy        # custom_branch_policies: true
gh api $R/staging/deployment-branch-policies --jq '.branch_policies[]|[.name,.type]'
gh api $R/production/deployment-branch-policies --jq '.branch_policies[]|[.name,.type]'
```

Then dispatch `Bench API (staging)` from a non-master branch: it must be rejected.

## Sentry (optional)

Not set up. Would add a dependency and send error data to a third party, so it needs owner approval first. Structured logs and the alert above cover the current need.

## Break-glass MFA reset (TOTP)

Normally a `super_admin` resets another user's MFA via `DELETE /api/v1/users/:id/mfa` (deletes `two_factor` rows, sets `two_factor_enabled = 0`, revokes all sessions, logs `MFA_RESET`).

If the last `super_admin` loses their authenticator and backup codes, reset via D1 directly (owner only):

```sh
cd api
bun x wrangler d1 execute DB --env production --remote --command \
  "DELETE FROM two_factor WHERE user_id = '<USER_ID>'; UPDATE user SET two_factor_enabled = 0 WHERE id = '<USER_ID>'; DELETE FROM session WHERE user_id = '<USER_ID>';"
```

**`BETTER_AUTH_SECRET` rotation impact:** encrypted TOTP backup codes (`storeBackupCodes: "encrypted"`) and active sessions depend on `BETTER_AUTH_SECRET`. Rotating it invalidates existing sessions and encrypted backup codes; users with MFA enabled will need to regenerate backup codes (or be reset via the endpoint above).
