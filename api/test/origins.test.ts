import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import wranglerRaw from "../wrangler.jsonc?raw";

const config = JSON.parse(wranglerRaw.replace(/^\s*\/\/.*$/gm, "")) as {
	env: Record<string, { vars: { CORS_ORIGIN: string } }>;
};

const webOrigins = {
	staging: [
		"https://staging-app-kasir.agprastyo.com",
		"https://staging-app-lokakas.agprastyo.com",
	],
	production: ["https://app-lokakas.agprastyo.com"],
};

function call(
	corsOrigin: string,
	path: string,
	origin: string,
	method: string,
) {
	return worker.fetch(
		new Request(`https://api.test${path}`, {
			method,
			headers: {
				Origin: origin,
				"Content-Type": "application/json",
				"Access-Control-Request-Method": "POST",
			},
			body:
				method === "POST"
					? JSON.stringify({ email: "x@y.z", password: "wrong-password" })
					: undefined,
		}),
		{ ...env, CORS_ORIGIN: corsOrigin },
		{
			waitUntil() {},
			passThroughOnException() {},
		} as unknown as ExecutionContext,
	);
}

describe.each(Object.entries(webOrigins))("%s origins", (name, origins) => {
	const cors = config.env[name]?.vars.CORS_ORIGIN ?? "";

	it.each(origins)("accepts %s (CORS + Better Auth)", async (origin) => {
		const pre = await call(cors, "/api/auth/sign-in/email", origin, "OPTIONS");
		expect(pre.headers.get("access-control-allow-origin")).toBe(origin);
		const res = await call(cors, "/api/auth/sign-in/email", origin, "POST");
		expect(res.status).not.toBe(403);
		expect(res.headers.get("access-control-expose-headers")).toContain(
			"Retry-After",
		);
	});

	it("rejects random origin (CORS + Better Auth)", async () => {
		const origin = "https://evil.example.com";
		const pre = await call(cors, "/api/auth/sign-in/email", origin, "OPTIONS");
		expect(pre.headers.get("access-control-allow-origin")).toBeNull();
		const res = await call(cors, "/api/auth/sign-in/email", origin, "POST");
		expect(res.status).toBe(403);
	});
});
