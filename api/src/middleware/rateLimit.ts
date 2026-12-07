import { createMiddleware } from "hono/factory";
import { fail } from "../lib/response";
import type { AppEnv } from "../types";

// Limit (120 req / 60s) is set in wrangler.jsonc `ratelimits`: approximate, per Cloudflare location, one bucket per IP (shared by all cashiers behind one store IP).
export const rateLimit = createMiddleware<AppEnv>(async (c, next) => {
	const ip = c.req.header("CF-Connecting-IP") ?? "local";
	let success = true;
	try {
		({ success } = await c.env.RATE_LIMITER.limit({ key: ip }));
	} catch (err) {
		// Fail open: a missing or broken limiter must not take the API down.
		console.error("rateLimit: limiter unavailable, allowing request", err);
	}
	if (!success) {
		return fail(c, "Too many requests, please try again later", 429);
	}
	await next();
});
