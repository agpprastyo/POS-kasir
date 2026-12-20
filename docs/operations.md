# Operations: error logs and alerts

Refs #245. Covers the production API Worker (`api/`). Rate limit and edge rules: [security.md](security.md).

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
| `pos-kasir 5xx errors` | more than 5 responses with status >= 500 in 5 min | `ALERT_5XX_COUNT` |

Counts cover the whole account (all zones), so web/landing 5xx also count.

The live 5xx alert already exists (policy name `pos-kasir 5xx errors`). The z-score spike alert is not supported by the script: the Cloudflare API rejects its trigger value/operator (error 17501).

## Run the script

Token: Account > Notifications > Edit. Never commit it.

```sh
export CF_API_TOKEN=...
export CF_ACCOUNT_ID=...
export ALERT_EMAIL=owner@example.com
bash scripts/cf-alerts.sh            # dry-run (default): prints bodies, sends nothing
bash scripts/cf-alerts.sh --apply    # GET policies, then POST unless the name exists
```

Idempotent: existing policies are matched by name and skipped, so re-running never duplicates. Run with `bash` (not `sh`). Exit is non-zero when Cloudflare returns `success` != true. Requires `curl` and `jq`.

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

## Oversized PRs (size/large)

Refs #386. `.github/workflows/label-pr.yml` counts additions + deletions of each PR, excluding lockfiles (`bun.lock`, `package-lock.json`), `api/drizzle/meta/*`, generated files (`*.gen.ts`, `*.generated.*`) and `docs/`. Above 800 lines it adds the `size/large` label and posts one comment (updated on re-push, never duplicated) suggesting a split per domain (migration / api / web) into sub-issues. The label and comment are removed when the PR drops to 800 or fewer. It is a non-blocking signal: the step never fails the check.

## Post-deploy smoke tests (issue #198)

The `Deploy to Cloudflare` workflow runs a Playwright smoke test after a deploy in the same environment (jobs `smoke-staging` / `smoke-production` in `.github/workflows/deploy-cloudflare.yml`, specs in `web/tests/smoke/`, config `web/playwright.smoke.config.ts`). Once enabled, a smoke failure turns the workflow run red and notifies like any failed run; traces/screenshots upload as the `smoke-*` artifact.

| Job | Spec | Checks | Writes |
| --- | --- | --- | --- |
| `smoke-staging` | `staging.spec.ts` | Login as admin, manager, cashier via UI; cashier cash checkout via UI; order in `GET /api/v1/orders`; stock drops by 1 and stock-history shows it (API + product page) | One `E2E-` product + one order (product deleted after; shift closed only if the smoke opened it) |
| `smoke-production` | `prod.spec.ts` | `lokakas`, `app-lokakas`, `api-lokakas/healthz` answer 200; old hosts redirect `301`/`301`/`308` with path+query preserved; login page shows the demo admin, the Turnstile gate keeps `Masuk` disabled until verified, and `GET /api/auth/get-session` answers 200 | Nothing (asserts zero non-GET `/api/v1/` requests) |

Production login completion itself is not asserted: the real Turnstile widget never completes in headless automation (verified 2026-12-13; a fake token gets `403`), so a full login is proven on staging, where the dummy Turnstile keys pass.

### Setup (one time, staging only)

Staging sits behind Cloudflare Access, so the job needs a service token:

1. Cloudflare dashboard > Zero Trust > Access > Service Auth: create a service token.
2. Add it to the Access application policy for the staging app host (Action `Service Auth`).
3. Store the values as GitHub secrets (repo Settings > Secrets, or the `staging` environment): `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`. This is the same token the API benchmark uses (`scripts/bench-api.ts`).
4. Optional: if the demo passwords were rotated, store `E2E_ADMIN_PASSWORD`, `E2E_MANAGER_PASSWORD`, `E2E_CASHIER_PASSWORD` secrets instead of the default `passwordrahasia`.

Until `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` exist, `smoke-staging` is skipped with a `::warning::` (the run stays green). Likewise `smoke-production` is skipped with a warning while the `E2E_ADMIN_PASSWORD` secret is empty (set it on the `production` environment to enable). With the secrets present, a smoke failure fails the run.

### Self-hosted smoke runner + IP Allow rule (#491)

Zone `agprastyo.com` (Free plan) keeps Bot Fight Mode (BFM) ON. BFM challenges GitHub-hosted runner IPs (Azure, dynamic) on `/api/auth/*` and cannot be skipped by WAF custom rules on Free; only an IP Access Rule (`whitelist`, "Allow") exempts a request. So both smoke jobs run on the owner's computer (`runs-on: [self-hosted, lokakas-smoke]`) and their first step after checkout runs `scripts/cf-ip-allow.sh --apply`. BFM is never toggled (replaces the #453 toggle).

`scripts/cf-ip-allow.sh [--apply]`: detects the egress IPs as Cloudflare sees them (`curl -4` / `curl -6` on `https://1.1.1.1/cdn-cgi/trace`, `ip=`; values are format-checked, both empty aborts). Keeps one rule per address family, mode `whitelist`, note `lokakas-smoke runner`: the IPv4 as `ip`, the IPv6 as its `/64` as `ip_range` (home ISPs hand out a /64 and the address rotates inside it). Deletes every other rule with that exact note (old IPs, other modes, duplicates), after the new ones exist. Idempotent; dry-run by default (prints what it would do, writes nothing). Env: `CF_ZONE_ID` (set in the workflow), `CF_API_TOKEN` or `CF_API_TOKEN_FILE` (runner only). The token goes to curl through a config fd, never argv or logs. Without a token `--apply` fails the step (red smoke, loud).

Threat model: per [Cloudflare](https://developers.cloudflare.com/waf/tools/ip-access-rules/), allowing an IP bypasses custom rules, rate limiting rules (`scripts/cf-rate-limit.sh`) and WAF managed rules, not only BFM, on every hostname of the zone (staging and production), and Allow hits do not show in Security Events. Turnstile and the Workers `LOGIN_LIMITER` are app-level and stay active. Acceptable only because the IP is the owner's home line. If the ISP puts the home line behind CGNAT (shared IPv4), strangers share the Allow: check that your public IPv4 is not shared (router WAN IP equals the detected IP) or drop the v4 rule. The IPs stay allowed after a run until the next run replaces them (remove them by hand if the runner is retired, see below).

**Workflow rules (do not break)**

- Only the two smoke jobs use the label. Triggers stay `push` (master, `v*` tags) and `workflow_dispatch`. Never add `runs-on: [self-hosted, ...]` to a job that can run on `pull_request`: the repo is PUBLIC and fork PR code would run on the owner's computer with the E2E credentials.
- Repo Settings > Actions > General > "Fork pull request workflows from outside collaborators": must be "Require approval for all external contributors" (API value `all_external_contributors`). The default `first_time_contributors` lets anyone with one merged commit run a fork PR workflow on the runner, which could read the token file and allow its own IP. Verify: `gh api repos/agpprastyo/POS-kasir/actions/permissions/fork-pr-contributor-approval` must print `{"approval_policy":"all_external_contributors"}`; fix with `gh api -X PUT repos/agpprastyo/POS-kasir/actions/permissions/fork-pr-contributor-approval -f approval_policy=all_external_contributors`. Keep it that way permanently ([GitHub: self-hosted runners on public repos](https://docs.github.com/en/actions/reference/security/secure-use)). Register the runner at repo level (a user-owned repo has no runner groups; a repo-level runner only serves this repo).
- Repo-write users can dispatch any branch onto the runner and see the environment secrets and the token file. Keep collaborators at owner only, and set the `staging` and `production` environments' deployment branches to `master` and tag pattern `v*` (Settings > Environments); an `if:` on the ref in the workflow does not help, a branch can edit it.
- The runner is persistent (not `--ephemeral`) and the token file is owned by the runner user, so every step of a smoke job (`bun install` lifecycle scripts, third-party actions) can read it. Accepted blast radius: see the leaked-token line below. Do not add unpinned or new third-party actions to the smoke jobs.
- Smoke secrets (`CF_ACCESS_CLIENT_*`, `E2E_*_PASSWORD`) stay as GitHub environment secrets. The Cloudflare API token is NOT a GitHub secret: it lives only on the runner.

**Runner install (one time, Linux)**

1. Dedicated user, no sudo: `sudo useradd -m -s /bin/bash gh-smoke`. Runner dir outside your project folders: `/opt/gh-smoke-runner` (owned by `gh-smoke`). No other credentials, SSH keys or `gh` login in that home.
2. Dependencies: `curl`, `jq`, `bash`. Bun is installed per job by `oven-sh/setup-bun`. Playwright system libraries, once: `sudo npx playwright install-deps chromium` (the job runs `playwright install chromium` without sudo).
3. Register: repo Settings > Actions > Runners > New self-hosted runner (Linux). As `gh-smoke`, extract in `/opt/gh-smoke-runner`, then `./config.sh --url https://github.com/agpprastyo/POS-kasir --token <one-time token> --labels lokakas-smoke --work /var/tmp/gh-smoke-work` (persistent runner; the workdir is a disposable checkout, delete it any time).
4. Cloudflare token: dashboard > My Profile > API Tokens > Create custom token `lokakas-smoke-ip-allow`, permission `Zone > Firewall Services > Edit` only, zone resources `Include > Specific zone > agprastyo.com`, TTL >= 1 year. Save on the runner: `install -m 600 -o gh-smoke /dev/stdin /opt/gh-smoke-runner/cf-api-token` (paste, Ctrl-D). Add to `/opt/gh-smoke-runner/.env` (the runner reads it at start, so restart the service after editing): `CF_API_TOKEN_FILE=/opt/gh-smoke-runner/cf-api-token`. Never put the token in GitHub or the repo. Renew before expiry.
5. Start as a service so it survives reboot: `cd /opt/gh-smoke-runner && sudo ./svc.sh install gh-smoke && sudo ./svc.sh start`. Status: `sudo ./svc.sh status`.
6. Verify (owner): run `workflow_dispatch` (environment `staging`) and confirm the smoke job is green and Cloudflare dashboard > Security > WAF > Tools > IP Access Rules shows the `lokakas-smoke runner` rules for your current IP(s). Check the dashboard shows an `ip` rule (and an `ip_range` rule if you have IPv6). Check BFM stays ON (`GET /zones/{zone}/bot_management` `.result.fight_mode` is `true` before, during and after).

Try the script by hand (dry-run, safe): `CF_ZONE_ID=<zone id> CF_API_TOKEN_FILE=/opt/gh-smoke-runner/cf-api-token bash scripts/cf-ip-allow.sh`; add `--apply` to change Cloudflare.

**Computer off or offline**: the smoke job stays queued (`timeout-minutes: 15` counts only from when a runner picks the job up, so it does not cap the wait). GitHub [automatically cancels](https://docs.github.com/en/actions/reference/limits) a self-hosted job queued for 24 h, so the smoke job ends cancelled (grey), not red, and nothing hangs forever; a newer push on the same ref also cancels it (workflow concurrency). The deploy jobs run on GitHub-hosted runners and are unaffected. Check the run after a deploy: a smoke job that is still queued means the computer is off. Once it is on again, re-run the smoke job (it runs `cf-ip-allow.sh` again, so a changed IP is fine). Once running, a stuck smoke is killed at 15 min and goes red. Ceiling: no automatic "runner offline" alert.

**Stop, remove, rotate**

- Stop: `sudo ./svc.sh stop` (smoke jobs queue, then cancel after 24 h). Remove: `sudo ./svc.sh uninstall`, `./config.sh remove --token <removal token>` as `gh-smoke`, delete `/opt/gh-smoke-runner` and the user.
- After the proof run, delete the repo secret `CF_BOTFIGHT_TOKEN` (Settings > Secrets > Actions) and revoke the old `lokakas-smoke-botfight` token: the workflow no longer uses it. Keep them only if you plan the rollback below.
- Always after removal: delete the `lokakas-smoke runner` rule in Cloudflare (dashboard > IP Access Rules, or `DELETE /zones/{zone}/firewall/access_rules/rules/{id}`), and revoke the API token `lokakas-smoke-ip-allow`.
- Rotate the token: create a new one, overwrite `cf-api-token` (mode 600), delete the old token in the dashboard. No restart needed, the file is read per run.
- Leaked token: it can only edit this zone's IP Access Rules (an attacker could allow their own IP, which bypasses BFM, custom rules, rate limiting and WAF managed rules on the whole zone, or block yours); not DNS, WAF custom rules themselves or Workers. Revoke it, review IP Access Rules.

**Rollback to GitHub-hosted + BFM toggle** (runner dead or abandoned): in `deploy-cloudflare.yml` set both smoke jobs back to `runs-on: ubuntu-latest`, drop the `Allow runner IP in Cloudflare` step, add `concurrency: group: cf-bfm-toggle` (`cancel-in-progress: false`) and, around the Playwright step, `bash scripts/cf-botfight.sh off` / `if: always()` `bash scripts/cf-botfight.sh on` with `CF_BOTFIGHT_TOKEN` (git history of #453, commit before this PR has the exact steps; `scripts/cf-botfight.sh` stays in the repo for this and for emergency manual use). The guard `[ -f scripts/cf-ip-allow.sh ]` in the workflow makes deploys of a pre-#491 tag skip the allow step with a warning (their own workflow file is used, so this only matters when dispatching an old `ref` with this workflow). Token for the toggle: `Zone > Bot Management > Edit` on this zone, repo secret `CF_BOTFIGHT_TOKEN`. While BFM is OFF the whole zone is unprotected by BFM (about 1-2 min per job). Manual restore: dashboard > `agprastyo.com` > Security > Bots > Bot Fight Mode ON, or `PUT {"fight_mode":true}` to `/zones/{zone}/bot_management` with the token.

### Run locally

```sh
cd web
bunx playwright install chromium
# Staging (needs the Access token in env):
SMOKE_BASE_URL=https://staging-app-lokakas.agprastyo.com \
CF_ACCESS_CLIENT_ID=... CF_ACCESS_CLIENT_SECRET=... \
bun run test:smoke tests/smoke/staging.spec.ts
# Production (read-only):
SMOKE_BASE_URL=https://app-lokakas.agprastyo.com \
bun run test:smoke tests/smoke/prod.spec.ts
```

The staging spec refuses any host that is not `staging-*` or localhost, so `SMOKE_BASE_URL=http://localhost:5173` against a local dev stack (web + `wrangler dev` API) works for local verification.

### If the production smoke fails

Treat a red production smoke as a bad deploy until proven otherwise:

1. Open the failed run's `smoke-production-*` artifact (trace/screenshot) and check which check failed.
2. Roll back manually in each worker directory: `npx wrangler rollback --env production` (previous version by default; pass a version id to pick one). D1 migrations are not rolled back by this.
3. Confirm `GET https://api-lokakas.agprastyo.com/healthz` and the login page again, then re-run the deploy workflow or fix forward.

## Sentry (optional)

Not set up. Would add a dependency and send error data to a third party, so it needs owner approval first. Structured logs and the alert above cover the current need.
