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
- Over-data test: `api/test/migration-over-data.test.ts` applies all migrations except the latest (per `api/drizzle/meta/_journal.json`), seeds representative rows (users, categories, products, orders + items, shifts, settings), applies the latest migration, and asserts the rows and key values survive with FK/NOT NULL constraints intact. It runs as part of the normal API vitest suite and automatically covers each new latest migration.

## Sentry (optional)

Not set up. Would add a dependency and send error data to a third party, so it needs owner approval first. Structured logs and the alert above cover the current need.
