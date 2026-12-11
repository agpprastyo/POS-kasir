import { createMiddleware } from "hono/factory";
import { fail } from "../lib/response";
import type { AppEnv } from "../types";

const SITEVERIFY_URL =
	"https://challenges.cloudflare.com/turnstile/v0/siteverify";

async function verifyTurnstile(
	secret: string,
	token: string,
	ip: string,
): Promise<boolean> {
	try {
		const res = await fetch(SITEVERIFY_URL, {
			method: "POST",
			body: new URLSearchParams({ secret, response: token, remoteip: ip }),
		});
		if (!res.ok) return false;
		const body = await res.json<{ success?: boolean }>();
		return body.success === true;
	} catch (err) {
		// Fail closed: with a secret set, an unreachable siteverify must not let logins through.
		console.error("loginGuard: siteverify failed, rejecting request", err);
		return false;
	}
}

// Limit (10 / 60s) is set in wrangler.jsonc `ratelimits` (LOGIN_LIMITER): approximate, per Cloudflare location, one bucket per IP.
// Turnstile is skipped while TURNSTILE_SECRET is unset (self-host, local dev).
export const loginGuard = createMiddleware<AppEnv>(async (c, next) => {
	const ip = c.req.header("CF-Connecting-IP") ?? "local";
	let success = true;
	try {
		({ success } = await c.env.LOGIN_LIMITER.limit({ key: ip }));
	} catch (err) {
		// Fail open: a missing or broken limiter must not lock everyone out of login.
		console.error("loginGuard: limiter unavailable, allowing request", err);
	}
	if (!success) {
		return fail(c, "Too many login attempts, please try again later", 429);
	}
	const secret = c.env.TURNSTILE_SECRET;
	if (secret) {
		const token = c.req.header("cf-turnstile-response");
		if (!token || !(await verifyTurnstile(secret, token, ip))) {
			return fail(c, "Turnstile verification failed", 403);
		}
	}
	await next();
});
