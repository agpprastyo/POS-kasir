import { Hono } from "hono";
import { cors } from "hono/cors";
import { handleScheduled } from "./cron";
import { OrderSyncDO } from "./durable-objects/OrderSyncDO";
import { logActivity, logLoginFailed } from "./lib/activity";
import { createAuth } from "./lib/betterAuth";
import { fail } from "./lib/response";
import { loginGuard } from "./middleware/loginGuard";
import { rateLimit } from "./middleware/rateLimit";
import { cancellationReasonRoutes } from "./routes/cancellationReasons";
import { categoryRoutes } from "./routes/categories";
import { customerRoutes } from "./routes/customers";
import { healthRoutes } from "./routes/health";
import { miscRoutes } from "./routes/misc";
import { orderRoutes } from "./routes/orders";
import { productRoutes } from "./routes/products";
import { promotionRoutes } from "./routes/promotions";
import { reportRoutes } from "./routes/reports";
import { settingRoutes } from "./routes/settings";
import { shiftRoutes } from "./routes/shifts";
import { userRoutes } from "./routes/users";
import type { AppEnv } from "./types";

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
			"cf-turnstile-response",
		],
		exposeHeaders: ["Retry-After"],
		credentials: true,
	});
	return middleware(c, next);
});

app.use("/api/*", rateLimit);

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

// Rate limit + Turnstile for login only; falls through to the Better Auth handler below.
app.post("/api/auth/sign-in/email", loginGuard);

// Better Auth handler (/api/auth/*)
app.on(["POST", "GET"], "/api/auth/*", async (c) => {
	const auth = createAuth(c.env);
	const res = await auth.handler(c.req.raw);
	if (c.req.path === "/api/auth/sign-in/email" && res.ok) {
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
			});
		}
	}
	// Better Auth answers 401 for wrong password and unknown email alike.
	if (
		c.req.method === "POST" &&
		c.req.path === "/api/auth/sign-in/email" &&
		res.status === 401
	) {
		logLoginFailed(c);
	}
	return res;
});

app.route("/", healthRoutes);
app.route("/", miscRoutes);
app.route("/api/v1/users", userRoutes);
app.route("/api/v1/categories", categoryRoutes);
app.route("/api/v1/cancellation-reasons", cancellationReasonRoutes);
app.route("/api/v1/products", productRoutes);
app.route("/api/v1/orders", orderRoutes);
app.route("/api/v1/promotions", promotionRoutes);
app.route("/api/v1/shifts", shiftRoutes);
app.route("/api/v1/customers", customerRoutes);
app.route("/api/v1/reports", reportRoutes);
app.route("/api/v1/settings", settingRoutes);

export { OrderSyncDO };

export default {
	fetch: app.fetch,
	scheduled: handleScheduled,
};
