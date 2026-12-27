import type { Context, Next } from "hono";
import { createMiddleware } from "hono/factory";
import { verifyPlayIntegrity } from "../lib/playIntegrity";
import { fail } from "../lib/response";
import type { AppEnv } from "../types";

const SITEVERIFY_URL =
	"https://challenges.cloudflare.com/turnstile/v0/siteverify";

const SITEVERIFY_TIMEOUT_MS = 3000;

async function verifyTurnstile(
	secret: string,
	token: string,
	ip: string | undefined,
): Promise<boolean> {
	try {
		const form = new URLSearchParams({ secret, response: token });
		if (ip) form.set("remoteip", ip);
		const res = await fetch(SITEVERIFY_URL, {
			method: "POST",
			body: form,
			signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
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
export const loginGuard = createMiddleware<AppEnv>(
	async (c, next) => await guard(c, next, true),
);

// Native Google sign-in (#520): same LOGIN_LIMITER bucket, no Turnstile (a native client cannot solve it; the Google signature is the proof).
export const loginRateLimit = createMiddleware<AppEnv>(
	async (c, next) => await guard(c, next, false),
);

async function guard(
	c: Context<AppEnv>,
	next: Next,
	turnstile: boolean,
): Promise<Response | undefined> {
	const clientIp = c.req.header("CF-Connecting-IP");
	const ip = clientIp ?? "local";
	let success = true;
	try {
		({ success } = await c.env.LOGIN_LIMITER.limit({ key: ip }));
	} catch (err) {
		// Fail open: a missing or broken limiter must not lock everyone out of login.
		console.error("loginGuard: limiter unavailable, allowing request", err);
	}
	if (!success) {
		c.header("Retry-After", "60");
		return fail(c, "Too many login attempts, please try again later", 429);
	}
	const secret = turnstile ? c.env.TURNSTILE_SECRET : undefined;
	if (secret) {
		const env = c.env as AppEnv["Bindings"] & {
			PLAY_INTEGRITY_PACKAGE_NAME?: string;
			PLAY_INTEGRITY_ACCESS_TOKEN?: string;
		};
		const integrityToken = c.req.header("x-play-integrity-token");
		if (
			integrityToken &&
			env.PLAY_INTEGRITY_PACKAGE_NAME &&
			env.PLAY_INTEGRITY_ACCESS_TOKEN
		) {
			const ok = await verifyPlayIntegrity(integrityToken, {
				packageName: env.PLAY_INTEGRITY_PACKAGE_NAME,
				accessToken: env.PLAY_INTEGRITY_ACCESS_TOKEN,
				expectedNonce: c.req.header("x-play-integrity-nonce"),
			});
			if (!ok) {
				return fail(c, "Play Integrity verification failed", 403);
			}
		} else {
			const token = c.req.header("cf-turnstile-response");
			if (!token || !(await verifyTurnstile(secret, token, clientIp))) {
				return fail(c, "Turnstile verification failed", 403);
			}
		}
	}
	await next();
}
