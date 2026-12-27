# Embedding the API in another Worker

A host Worker can mount this API, add its own routes, and share the same D1, KV and R2 bindings.

Import only from `api/src/embed.ts` (package export `./embed`). It re-exports and has no side effects; anything else under `api/src/` is internal and may change.

```ts
import { createApp, handleScheduled } from "lokakas-api/embed";

const app = createApp({
	featureResolver: async (c) => ({ loyalty: await isEnabled(c.env) }), // optional, sets c.var.features
	middleware: [hostAuditMiddleware], // optional, runs after CORS + rate limit, before every route
	routes: (app) => app.get("/host/ping", (c) => c.text("pong")), // optional, mounted after core routes
});

export default {
	fetch: app.fetch,
	scheduled: handleScheduled, // optional; omit to disable backups/cleanup
};
```

> **Upgrade note:** the host import path changed from `pos-kasir-worker/embed` to `lokakas-api/embed` (package renamed). `OrderSyncDO` is still exported as a deprecated no-op stub for one release (#671/#673) so hosts can drop their `ORDER_SYNC_DO` binding and add a `deleted_classes` migration cleanly.

`createApp()` with no options is exactly what the default Worker (`api/src/index.ts`) serves. Core routes ignore `featureResolver`; it only feeds host middleware/routes. Alternatively mount it in an existing Hono app: `host.route("/", createApp())`.

## Workspace features and limits

Optional per-workspace flags and numeric limits. Default (option unset, key missing, resolver failing): everything allowed, no limits, so default behavior is unchanged.

```ts
import { createApp, type WorkspaceFeatures } from "lokakas-api/embed";

const app = createApp({
	workspaceFeatures: async (workspaceId, c): Promise<WorkspaceFeatures> => ({
		flags: { "reports.export": false }, // missing key = allowed
		limits: { products: 100 }, // missing key = unlimited
	}),
});
```

- Keys: `FEATURE_KEYS` (`reports.export`, `reports.advanced`, `rbac.custom_roles`, `backup.restore`, `activity_log`) and `LIMIT_KEYS` (`products`, `users`). Unknown keys are ignored.
- Helpers (exported from `embed.ts`): `can(c, key)` (default `true`), `limitOf(c, key)` (default `undefined`), `requireFeature(key)` (middleware), `assertWithinLimit(c, key, currentCount)` (returns a `Response` or `null`).
- **Ordering rule:** mount `requireFeature` and call `can`, `limitOf`, `assertWithinLimit` only AFTER `requireAuth` (the step that sets `workspaceId`). Before it, every helper returns the allow-all defaults. When `workspaceFeatures` is set and a helper runs before `workspaceId` exists, one error line with the route path is logged per request.
- The resolver runs lazily, at most once per request, and only once `workspaceId` is set (by `requireAuth`, by the Midtrans webhook, or by host middleware). It is separate from the pre-auth `featureResolver`, which is unchanged.
- Fail open: a resolver that throws, returns a non-object (including `null`) or takes longer than 2 seconds yields the defaults, so during a resolver outage denied flags and limits are not enforced. One log line with the opaque workspace id and a reason (`timeout`, `throw`, `invalid result`) is written, no request or user data. A hung resolver call is not cancelled.
- Flags: only the boolean `false` denies; `0`, `null` or `"false"` allow.
- Limits: a request is denied when `currentCount >= limit`. `0` denies everything, including a count of 0; negative values deny everything; `Infinity` never denies; `NaN` and non-numbers are ignored (unlimited). `Infinity` does not survive JSON: a stored value becomes `null`, which means unlimited.
- Denial is always `403`, never `401`: `details.code` is `feature_disabled` (with `details.feature`) or `limit_reached` (with `details.limit`).
- Never gated: offline mode, checkout, shifts, order history.
- Core routes use the helpers: `POST /products`, `POST /users`, product restore (`POST /products/trash/:id/restore`) and user reactivation (`POST /users/:id/toggle-status`, inactive to active) enforce `products` and `users` with the count in the same SQL statement; deactivation and updates are never gated.

## Email (password reset, verification)

Optional sender injected by the host; the API has no SMTP/provider of its own (#131 not required).

```ts
import { createApp, type SendEmail } from "lokakas-api/embed";

const sendEmail: SendEmail = async ({ to, subject, text, html }) => {
	await resend.emails.send({ from: "LokaKas <no-reply@example.com>", to, subject, text, html });
};
const app = createApp({ sendEmail });
```

- Set: Better Auth `sendResetPassword` (`POST /api/auth/request-password-reset`) and `sendVerificationEmail` (`/send-verification-email`) call it with Indonesian messages (`api/src/lib/emailTemplates.ts`) carrying both `text` (plain-text fallback) and optional `html` (table-based, inline CSS, dark-mode progressive enhancement). Hosts should forward both parts; hosts that ignore `html` remain compatible. The link is built from `BETTER_AUTH_URL`; the reset link lands on the API `reset-password/:token` route, which redirects to the `redirectTo` the client sent (needs a trusted origin, i.e. in `CORS_ORIGIN`).
- Unset: unchanged. No email is sent and `request-password-reset` answers `400 RESET_PASSWORD_DISABLED`.
- The send runs in `waitUntil` (no wait, no timing signal for unknown emails). A throwing or rejecting sender never fails the request: one log line (`email send failed`, kind, error name), never the address, token or link. Without an `ExecutionContext` (e.g. `app.request` in tests) the send is dropped.
- `requireEmailVerification?: boolean` (default `false`): unverified emails cannot sign in (`403`). Honoured only together with `sendEmail` (nobody could verify otherwise). CE standalone never sets it: users created by an admin have unverified emails, so enabling it there would lock them out. The host must verify or backfill `user.email_verified` for existing users before turning it on. `sendOnSignUp` stays unset; Better Auth then sends the verification email on sign-up/sign-in attempts when this is on.

## Binding contract

The host `wrangler.jsonc` must provide the same bindings as `api/wrangler.jsonc`.

| Binding | Type | Required | Notes |
|---|---|---|---|
| `DB` | D1 | yes | Shared database, see migrations below |
| `KV` | KV namespace | yes | Idempotency, health check |
| `R2` | R2 bucket | yes | Branding assets, backups. Image assets (`products/`, `branding/`, and `workspaces/<id>/...` for non-default workspaces) are served without authentication to anyone holding the URL; the URL carries a random UUID and is not guessable, but it is not access-controlled. Do not store private files under those prefixes. |
| `ORDER_SYNC_DO` | Durable Object, class `OrderSyncDO` | no (deprecated, #673) | Replaced by HTTP polling; remove binding and add `migrations` entry `deleted_classes: ["OrderSyncDO"]` |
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

