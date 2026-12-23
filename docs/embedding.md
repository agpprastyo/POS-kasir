# Embedding the API in another Worker

A host Worker can mount this API, add its own routes, and share the same D1, KV, R2 and Durable Object bindings.

Import only from `api/src/embed.ts` (package export `./embed`). It re-exports and has no side effects; anything else under `api/src/` is internal and may change.

```ts
import { createApp, handleScheduled, OrderSyncDO } from "pos-kasir-worker/embed";

const app = createApp({
	featureResolver: async (c) => ({ loyalty: await isEnabled(c.env) }), // optional, sets c.var.features
	middleware: [hostAuditMiddleware], // optional, runs after CORS + rate limit, before every route
	routes: (app) => app.get("/host/ping", (c) => c.text("pong")), // optional, mounted after core routes
});

export { OrderSyncDO }; // required: wrangler binds the class by name from the host Worker's main module
export default {
	fetch: app.fetch,
	scheduled: handleScheduled, // optional; omit to disable backups/cleanup
};
```

`createApp()` with no options is exactly what the default Worker (`api/src/index.ts`) serves. Core routes ignore `featureResolver`; it only feeds host middleware/routes. Alternatively mount it in an existing Hono app: `host.route("/", createApp())`.

## Binding contract

The host `wrangler.jsonc` must provide the same bindings as `api/wrangler.jsonc`.

| Binding | Type | Required | Notes |
|---|---|---|---|
| `DB` | D1 | yes | Shared database, see migrations below |
| `KV` | KV namespace | yes | Idempotency, health check |
| `R2` | R2 bucket | yes | Branding assets, backups. Image assets (`products/`, `branding/`, and `workspaces/<id>/...` for non-default workspaces) are served without authentication to anyone holding the URL; the URL carries a random UUID and is not guessable, but it is not access-controlled. Do not store private files under those prefixes. |
| `ORDER_SYNC_DO` | Durable Object, class `OrderSyncDO` | yes | Needs a `migrations` entry with `new_sqlite_classes: ["OrderSyncDO"]` in the host config |
| `RATE_LIMITER`, `LOGIN_LIMITER` | Rate Limiting | yes (fail open if broken) | |
| `CORS_ORIGIN` | var | yes | Explicit comma-separated origins; `*` or empty answers 500 |
| `APP_NAME` | var | yes | |
| `ENABLE_DEMO_RESET` | var | yes | `"false"` outside demo |
| `BETTER_AUTH_SECRET` | secret | yes | |
| `BETTER_AUTH_URL` | var | no | Defaults to `http://localhost:8787`; set to the public https URL |
| `BACKUP_PASSPHRASE` | secret | no | Missing = backups fail closed |
| `MIDTRANS_SERVER_KEY`, `MIDTRANS_IS_PRODUCTION` | secret/var | no | Payment |
| `TURNSTILE_SECRET` | secret | no | Unset = Turnstile skipped |
| `GOOGLE_CLIENT_ID` | var | no | Unset = Google sign-in off |

Type the host env as `WorkerEnv` (exported from `embed.ts`). Add a `crons` trigger in the host config if `scheduled` is exported.

## D1 migrations

The API owns the tables created by `api/drizzle/*.sql`. The host must not alter or drop them. To keep both sets of migrations applying cleanly on one database:

1. Keep the host migrations in a separate directory (`migrations_dir`), never inside `api/drizzle/`.
2. Give each side its own tracking table: the API uses wrangler's default `d1_migrations`; set `"migrations_table": "host_d1_migrations"` on the host's `d1_databases` entry. Without this, wrangler sees the other side's files as unknown/missing.
3. Prefix host tables (for example `host_`) so names never clash with API tables. Foreign keys from host tables to API tables (`user`, `orders`, ...) are fine; never the reverse.
4. Apply the API migrations first (`npm run db:migrate:remote` in `api/`), then the host's. A new API migration must not rely on host tables.

## Workspaces (#540)

Every authenticated request runs in one workspace, chosen by `requireAuth` in this order: `X-Workspace-Id` header (must be a membership, else `403`), the session's `active_workspace_id` (set by `POST /api/v1/workspaces/switch`), the user's only membership. Several memberships and no choice: `403`. Error bodies carry `details.code`: `WORKSPACE_NOT_MEMBER`, `WORKSPACE_REQUIRED`, `NO_WORKSPACE`. Permissions are read from the user's role in that workspace (`workspace_members.role_id`).

- `GET /api/v1/workspaces` lists `{id, name, slug, role}`; `GET /api/auth/get-session` adds `session.activeWorkspaceId` (resolved value, `null` when none). The header is allowed by CORS.
- Host code outside the core routes must use `createWorkspaceDb(c)` (after `requireAuth`) or `createWorkspaceDbFor(db, workspaceId)` from `api/src/lib/db.ts`; both throw when the workspace is unset. `scripts/check-schema-gates.sh` rejects `createDb(` elsewhere in `api/src`.
- Migration 0012 makes every existing user a member of `default` and installs triggers that keep that one membership in step with `user.role_id`, so host writers that only know `user` stay consistent. Memberships of other workspaces are written by the host explicitly. This API creates no workspace besides `default`.

