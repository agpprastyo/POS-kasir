import { createMiddleware } from "hono/factory";
import { fail } from "../lib/response";
import type { AppEnv } from "../types";

// Limit (120 req / 60s per location) is configured in wrangler.jsonc `ratelimits`.
export const rateLimit = createMiddleware<AppEnv>(async (c, next) => {
	const ip = c.req.header("CF-Connecting-IP") ?? "local";
	const { success } = await c.env.RATE_LIMITER.limit({ key: ip });
	if (!success) {
		return fail(c, "Too many requests, please try again later", 429);
	}
	await next();
});
