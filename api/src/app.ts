import type { Me } from "@lokakas/shared";
import { eq } from "drizzle-orm";
import { type Context, Hono, type MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { schema } from "./db";
import { logActivity, logLoginFailed } from "./lib/activity";
import {
	BLOCKED_AUTH_PATHS,
	BLOCKED_AUTH_PREFIX,
	createAuth,
} from "./lib/betterAuth";
import { createWorkspaceDbFor, DEFAULT_WORKSPACE_ID } from "./lib/db";
import type { SendEmail } from "./lib/emailTemplates";
import type { WorkspaceFeaturesResolver } from "./lib/features";
import { fail, ok } from "./lib/response";
import { listMemberships, resolveActiveWorkspaceId } from "./lib/workspace";
import { requireAuth } from "./middleware/auth";
import { loginGuard, loginRateLimit } from "./middleware/loginGuard";
import { rateLimit } from "./middleware/rateLimit";
import { backupRoutes } from "./routes/backups";
import { cancellationReasonRoutes } from "./routes/cancellationReasons";
import { categoryRoutes } from "./routes/categories";
import { customerGroupRoutes } from "./routes/customerGroups";
import { customerRoutes } from "./routes/customers";
import { expenseRoutes } from "./routes/expenses";
import { healthRoutes } from "./routes/health";
import { ingredientRoutes } from "./routes/ingredients";
import { miscRoutes } from "./routes/misc";
import { orderRoutes } from "./routes/orders";
import { productRoutes } from "./routes/products";
import { promotionRoutes } from "./routes/promotions";
import { receivableRoutes } from "./routes/receivables";
import { reportRoutes } from "./routes/reports";
import { roleRoutes } from "./routes/roles";
import { settingRoutes } from "./routes/settings";
import { shiftRoutes } from "./routes/shifts";
import { supplierRoutes } from "./routes/suppliers";
import { userRoutes } from "./routes/users";
import { voucherRoutes } from "./routes/vouchers";
import { workspaceBackupRoutes } from "./routes/workspaceBackup";
import { workspaceRoutes } from "./routes/workspaces";
import type { AppEnv } from "./types";

export interface CreateAppOptions {
	/** Resolved per request after CORS and rate limiting; result is exposed as `c.var.features` for host middleware/routes. Core routes ignore it. */
	featureResolver?: (
		c: Context<AppEnv>,
	) => Record<string, boolean> | Promise<Record<string, boolean>>;
	/** Per-workspace flags and limits, read lazily (once per request, only when a helper from `lib/features.ts` runs after auth). Throwing or timing out fails open to defaults. Unset = everything allowed, no limits. */
	workspaceFeatures?: WorkspaceFeaturesResolver;
	/** Host email sender. Set = Better Auth sends password-reset and verification emails through it (Indonesian plain text); throwing is logged and swallowed. Unset = no email, `request-password-reset` answers `RESET_PASSWORD_DISABLED`. Does not turn on `requireEmailVerification` by itself. */
	sendEmail?: SendEmail;
	/** Unverified emails cannot sign in. Only honoured together with `sendEmail` (nobody could verify otherwise). Default false. */
	requireEmailVerification?: boolean;
	/** Run on every request after CORS, rate limiting and `featureResolver`, before any route. */
	middleware?: MiddlewareHandler<AppEnv>[];
	/** Called after all core routes are mounted: add host routes here. */
	routes?: (app: Hono<AppEnv>) => void;
}

// Instance-wide flag: always lives in the `default` workspace, whichever workspace the new user later joins.
const releaseBootstrapClaim = (d1: D1Database) =>
	d1
		.prepare(
			"DELETE FROM settings WHERE workspace_id = ? AND key = 'bootstrap_claimed'",
		)
		.bind(DEFAULT_WORKSPACE_ID)
		.run();

/** Workspace a sign-in is logged under: the user's only membership, else `default` if a member, else any. */
async function loginWorkspaceId(d1: D1Database, userId: string) {
	try {
		const ms = await listMemberships(d1, userId);
		return (
			resolveActiveWorkspaceId(ms) ??
			ms.find((m) => m.workspaceId === DEFAULT_WORKSPACE_ID)?.workspaceId ??
			ms[0]?.workspaceId ??
			DEFAULT_WORKSPACE_ID
		);
	} catch {
		return DEFAULT_WORKSPACE_ID;
	}
}

// Better Auth answers that carry `user`: they lost `user.role` with the dropped column (#357), so it is refilled from `roles`.
const AUTH_USER_PATHS = new Set([
	"/api/auth/get-session",
	"/api/auth/sign-in/email",
	"/api/auth/sign-in/social",
	"/api/auth/sign-up/email",
]);

/** Adds `user.role` (name from `roles`, the dropped users.role column's replacement, #357) to an auth answer and, when it carries a session (get-session), `session.activeWorkspaceId` (resolved: stored choice, else the only membership, else null); everything else is untouched. */
async function withActiveWorkspace(d1: D1Database, res: Response) {
	if (!res.ok) return res;
	const body = await res
		.clone()
		.json<{
			session?: { activeWorkspaceId?: string | null };
			user?: { id?: string; role?: string };
		} | null>()
		.catch(() => null);
	if (!body?.user?.id) return res;
	const ms = await listMemberships(d1, body.user.id);
	if (body.session) {
		body.session.activeWorkspaceId = resolveActiveWorkspaceId(
			ms,
			body.session.activeWorkspaceId,
		);
	}
	const active =
		ms.find((m) => m.workspaceId === body.session?.activeWorkspaceId) ??
		ms.find((m) => m.workspaceId === DEFAULT_WORKSPACE_ID) ??
		ms[0];
	if (active?.roleName) body.user.role = active.roleName;
	const headers = new Headers(res.headers);
	headers.delete("content-length");
	return new Response(JSON.stringify(body), {
		status: res.status,
		statusText: res.statusText,
		headers,
	});
}

export function createApp(options: CreateAppOptions = {}): Hono<AppEnv> {
	const app = new Hono<AppEnv>();

	app.use("*", async (c, next) => {
		const rawOrigin: string | undefined = c.env.CORS_ORIGIN;
		if (!rawOrigin || rawOrigin === "*") {
			return fail(
				c,
				"Server misconfigured: CORS_ORIGIN must be an explicit origin",
				500,
			);
		}
		const allowedOrigins = rawOrigin
			.split(",")
			.map((o) => o.trim())
			.filter(Boolean);
		const middleware = cors({
			origin: (origin) => (allowedOrigins.includes(origin) ? origin : ""),
			allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
			allowHeaders: [
				"Content-Type",
				"Authorization",
				"Idempotency-Key",
				"X-Workspace-Id",
				"cf-turnstile-response",
			],
			exposeHeaders: ["Retry-After"],
			credentials: true,
		});
		return middleware(c, next);
	});

	app.use("/api/*", rateLimit);

	const {
		featureResolver,
		workspaceFeatures,
		middleware = [],
		routes,
	} = options;
	if (workspaceFeatures) {
		app.use("*", async (c, next) => {
			c.set("workspaceFeaturesResolver", workspaceFeatures);
			await next();
		});
	}
	if (featureResolver) {
		app.use("*", async (c, next) => {
			c.set("features", await featureResolver(c));
			await next();
		});
	}
	for (const mw of middleware) app.use("*", mw);

	app.onError((err, c) => {
		// Only these fields are logged: never body, headers, cookies or user data.
		console.error(
			JSON.stringify({
				level: "error",
				requestId: c.req.header("cf-ray") ?? crypto.randomUUID(),
				method: c.req.method,
				path: c.req.path,
				status: 500,
				name: err.name,
				// Drizzle appends "\nparams: <bound values>" (emails, hashes): keep only the part before it.
				message: err.message.split("\nparams:")[0]?.slice(0, 300),
			}),
		);
		return fail(c, "Internal server error", 500);
	});

	// Explicit denylist of Better Auth account/social routes (api/test/google-signin.test.ts fails on any route not classified).
	app.use("/api/auth/*", async (c, next) => {
		const sub = c.req.path.slice("/api/auth".length);
		if (
			BLOCKED_AUTH_PATHS.includes(sub) ||
			sub.startsWith(BLOCKED_AUTH_PREFIX)
		) {
			return fail(c, "Not found", 404);
		}
		await next();
	});

	// Rate limit + Turnstile for login and password reset request; falls through to the Better Auth handler below.
	app.post("/api/auth/sign-in/email", loginGuard);
	app.post("/api/auth/request-password-reset", loginGuard);
	app.post("/api/auth/reset-password", loginRateLimit);
	// Native Google ID-token sign-in (#520): same limiter, no Turnstile.
	app.post("/api/auth/sign-in/social", loginRateLimit, async (c, next) => {
		// ID-token path only: the redirect flow needs a client secret and would end in a 500.
		const body = await c.req.raw
			.clone()
			.json<{ idToken?: { token?: unknown } }>()
			.catch(() => null);
		if (typeof body?.idToken?.token !== "string") {
			return fail(c, "idToken.token is required", 400);
		}
		await next();
	});

	// Better Auth handler (/api/auth/*)
	app.on(["POST", "GET"], "/api/auth/*", async (c) => {
		// Bootstrap (#129): only the very first sign-up (empty user table) is public
		// and becomes super_admin; afterwards registration is closed. The claim is a
		// single insert-if-absent against `settings`, so concurrent first sign-ups
		// race on one statement and exactly one wins.
		// ponytail: a crash after claiming but before sign-up leaves registration
		// closed on an empty DB; recover by creating the first admin with
		// api/scripts/create-admin.mjs.
		const isSignUp =
			c.req.method === "POST" && c.req.path === "/api/auth/sign-up/email";
		let bootstrapClaimed = false;
		if (isSignUp) {
			const claim = await c.env.DB.prepare(
				"INSERT OR IGNORE INTO settings (workspace_id, key, value, updated_at) SELECT ?, 'bootstrap_claimed', '1', datetime('now') WHERE NOT EXISTS (SELECT 1 FROM user)",
			)
				.bind(DEFAULT_WORKSPACE_ID)
				.run();
			bootstrapClaimed = claim.meta.changes === 1;
			if (!bootstrapClaimed) {
				return fail(c, "Registration is closed", 403);
			}
		}

		// Native ID-token sign-in (#554): a client with no Origin/Referer/Sec-Fetch-* is not a browser (browsers always send one on POST), but a cookie-jar HTTP client may attach a stale
		// session cookie, which makes Better Auth demand an Origin (403 MISSING_OR_NULL_ORIGIN). The route needs no cookie, so drop it; any browser-like request keeps the full check.
		let req = c.req.raw;
		const h = req.headers;
		if (
			c.req.path === "/api/auth/sign-in/social" &&
			h.has("cookie") &&
			!h.has("origin") &&
			!h.has("referer") &&
			!h.has("sec-fetch-site") &&
			!h.has("sec-fetch-mode") &&
			!h.has("sec-fetch-dest")
		) {
			const headers = new Headers(h);
			headers.delete("cookie");
			req = new Request(req, { headers });
		}
		const { sendEmail, requireEmailVerification } = options;
		const auth = createAuth(
			c.env,
			sendEmail && {
				sendEmail,
				requireEmailVerification,
				waitUntil: (p) => {
					try {
						c.executionCtx.waitUntil(p);
					} catch {
						// no ExecutionContext (e.g. app.request in tests): the send is lost, only the 200 stays
					}
				},
			},
		);
		const res = await auth.handler(req);
		if (isSignUp && bootstrapClaimed) {
			if (res.ok) {
				const body: { user?: { id?: string } } | null = await res
					.clone()
					.json<{ user?: { id?: string } }>()
					.catch(() => null);
				const userId = body?.user?.id;
				if (userId) {
					try {
						await createWorkspaceDbFor(c.env.DB, DEFAULT_WORKSPACE_ID)
							.update(schema.user)
							.set({ roleId: "role-super-admin" })
							.where(eq(schema.user.id, userId));
					} catch (e) {
						// Promotion failed: drop the unpromoted first user (account/session cascade) and
						// release the claim in one batch, so bootstrap can be retried.
						try {
							await c.env.DB.batch([
								c.env.DB.prepare("DELETE FROM user WHERE id = ?").bind(userId),
								c.env.DB.prepare(
									"DELETE FROM settings WHERE workspace_id = ? AND key = 'bootstrap_claimed'",
								).bind(DEFAULT_WORKSPACE_ID),
							]);
						} catch (cleanupErr) {
							// the promotion error stays the one the caller sees
							console.error("bootstrap promotion failed", e);
							console.error("bootstrap cleanup failed", cleanupErr);
						}
						throw e;
					}
				} else {
					// Sign-up succeeded without a user id: nothing to promote, release the claim.
					await releaseBootstrapClaim(c.env.DB);
				}
			} else {
				// Sign-up rejected (e.g. validation): release the claim so bootstrap can retry.
				await releaseBootstrapClaim(c.env.DB);
			}
		}
		const isSignIn =
			c.req.path === "/api/auth/sign-in/email" ||
			c.req.path === "/api/auth/sign-in/social";
		if (isSignIn && res.ok) {
			// Only the user id is read from the response: never the token or the request body.
			const body: { user?: { id?: string } } | null = await res
				.clone()
				.json<{ user?: { id?: string } }>()
				.catch(() => null);
			const userId = body?.user?.id;
			if (userId) {
				logActivity(c, {
					action: "LOGIN_SUCCESS",
					entity: "USER",
					entityId: userId,
					userId,
					workspaceId: await loginWorkspaceId(c.env.DB, userId),
				});
			}
		}
		// Better Auth answers 401 for wrong password and unknown email alike (social: bad token or unknown user; 403 = unverified, inactive or second Google subject).
		const isSocial = c.req.path === "/api/auth/sign-in/social";
		if (
			c.req.method === "POST" &&
			isSignIn &&
			(res.status === 401 || (isSocial && res.status === 403))
		) {
			// ponytail: no user yet, so failed logins are logged in `default`; per-workspace login auditing needs the workspace in the sign-in request.
			logLoginFailed(c, DEFAULT_WORKSPACE_ID);
		}
		if (AUTH_USER_PATHS.has(c.req.path)) {
			return withActiveWorkspace(c.env.DB, res);
		}
		return res;
	});

	app.route("/", healthRoutes);
	app.route("/", miscRoutes);
	app.get("/api/v1/me", requireAuth, (c) => {
		const { id, name, email, role, roleId, permissions, isSuperAdmin } =
			c.get("user");
		const me: Me = { id, name, email, role, roleId, permissions, isSuperAdmin };
		return ok(c, me);
	});
	app.route("/api/v1/workspaces", workspaceRoutes);
	app.route("/api/v1/users", userRoutes);
	app.route("/api/v1/roles", roleRoutes);
	app.route("/api/v1/categories", categoryRoutes);
	app.route("/api/v1/cancellation-reasons", cancellationReasonRoutes);
	app.route("/api/v1/products", productRoutes);
	app.route("/api/v1/ingredients", ingredientRoutes);
	app.route("/api/v1/suppliers", supplierRoutes);
	app.route("/api/v1/orders", orderRoutes);
	app.route("/api/v1/promotions", promotionRoutes);
	app.route("/api/v1/vouchers", voucherRoutes);
	app.route("/api/v1/shifts", shiftRoutes);
	app.route("/api/v1/customers", customerRoutes);
	app.route("/api/v1/customer-groups", customerGroupRoutes);
	app.route("/api/v1/expenses", expenseRoutes);
	app.route("/api/v1/receivables", receivableRoutes);
	app.route("/api/v1/reports", reportRoutes);
	app.route("/api/v1/settings", settingRoutes);
	app.route("/api/v1/backups", backupRoutes);
	app.route("/api/v1/workspace-backup", workspaceBackupRoutes);

	routes?.(app);

	return app;
}
