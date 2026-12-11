import { env } from "cloudflare:test";
import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { loginGuard } from "../src/middleware/loginGuard";
import type { AppEnv } from "../src/types";

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function limiter(max: number) {
	let n = 0;
	const keys: string[] = [];
	return {
		keys,
		limit: async ({ key }: { key: string }) => {
			keys.push(key);
			return { success: ++n <= max };
		},
	};
}

function signIn(
	bindings: Record<string, unknown>,
	headers: Record<string, string> = {},
) {
	const app = new Hono<AppEnv>();
	app.post("/api/auth/sign-in/email", loginGuard);
	app.post("/api/auth/sign-in/email", (c) => c.text("ok"));
	return app.request(
		"/api/auth/sign-in/email",
		{ method: "POST", headers: { "CF-Connecting-IP": "1.2.3.4", ...headers } },
		bindings as unknown as AppEnv["Bindings"],
	);
}

function mockSiteverify(
	reply: Response | Error,
): ReturnType<typeof vi.spyOn<typeof globalThis, "fetch">> {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
		if (reply instanceof Error) throw reply;
		return reply.clone();
	});
}

afterEach(() => vi.restoreAllMocks());

describe("loginGuard", () => {
	it("AUTH-N11 429 on the 11th attempt from one IP", async () => {
		const LOGIN_LIMITER = limiter(10);
		for (let i = 0; i < 10; i++) {
			expect((await signIn({ LOGIN_LIMITER })).status).toBe(200);
		}
		const res = await signIn({ LOGIN_LIMITER });
		expect(res.status).toBe(429);
		expect(await res.json()).toEqual({
			success: false,
			message: "Too many login attempts, please try again later",
		});
		expect(res.headers.get("Retry-After")).toBe("60");
		expect(new Set(LOGIN_LIMITER.keys)).toEqual(new Set(["1.2.3.4"]));
	});

	it("AUTH-N12 403 when secret is set and token is missing", async () => {
		const spy = mockSiteverify(Response.json({ success: true }));
		const res = await signIn({
			LOGIN_LIMITER: limiter(10),
			TURNSTILE_SECRET: "s",
		});
		expect(res.status).toBe(403);
		expect(await res.json()).toEqual({
			success: false,
			message: "Turnstile verification failed",
		});
		expect(spy).not.toHaveBeenCalled();
	});

	it("AUTH-N13 403 when siteverify rejects the token", async () => {
		mockSiteverify(
			Response.json({
				success: false,
				"error-codes": ["invalid-input-response"],
			}),
		);
		const res = await signIn(
			{ LOGIN_LIMITER: limiter(10), TURNSTILE_SECRET: "s" },
			{ "cf-turnstile-response": "bad" },
		);
		expect(res.status).toBe(403);
	});

	it("AUTH-N14 403 (fail closed) when siteverify errors", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		for (const reply of [
			new Error("network down"),
			new Response("x", { status: 500 }),
		]) {
			mockSiteverify(reply);
			const res = await signIn(
				{ LOGIN_LIMITER: limiter(10), TURNSTILE_SECRET: "s" },
				{ "cf-turnstile-response": "tok-9f3a-secret" },
			);
			expect(res.status).toBe(403);
		}
		expect(JSON.stringify(log.mock.calls)).not.toContain("tok-9f3a-secret");
	});

	it("AUTH-N14 403 (fail closed) when siteverify answers 200 with a non-JSON body", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		mockSiteverify(new Response("<html>"));
		const res = await signIn(
			{ LOGIN_LIMITER: limiter(10), TURNSTILE_SECRET: "s" },
			{ "cf-turnstile-response": "tok-9f3a-secret" },
		);
		expect(res.status).toBe(403);
		expect(JSON.stringify(log.mock.calls)).not.toContain("tok-9f3a-secret");
	});

	it("AUTH-N14 403 (fail closed) when siteverify times out after 3 s", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const timeout = vi
			.spyOn(AbortSignal, "timeout")
			.mockImplementation(() =>
				AbortSignal.abort(new DOMException("timed out", "TimeoutError")),
			);
		// Never answers on its own; only the abort signal ends it.
		vi.spyOn(globalThis, "fetch").mockImplementation(
			(_url, init) =>
				new Promise((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					);
					if (init?.signal?.aborted) reject(init.signal.reason);
				}),
		);
		const res = await signIn(
			{ LOGIN_LIMITER: limiter(10), TURNSTILE_SECRET: "s" },
			{ "cf-turnstile-response": "tok-9f3a-secret" },
		);
		expect(res.status).toBe(403);
		expect(timeout).toHaveBeenCalledWith(3000);
	});

	it("AUTH-P06 passes when siteverify accepts the token", async () => {
		const spy = mockSiteverify(Response.json({ success: true }));
		const res = await signIn(
			{ LOGIN_LIMITER: limiter(10), TURNSTILE_SECRET: "secret-1" },
			{ "cf-turnstile-response": "good" },
		);
		expect(res.status).toBe(200);
		const [url, init] = spy.mock.calls[0] ?? [];
		expect(url).toBe(SITEVERIFY);
		const body = init?.body as URLSearchParams;
		expect(body.get("secret")).toBe("secret-1");
		expect(body.get("response")).toBe("good");
		expect(body.get("remoteip")).toBe("1.2.3.4");
	});

	it("AUTH-P06 omits remoteip when CF-Connecting-IP is absent", async () => {
		const spy = mockSiteverify(Response.json({ success: true }));
		const app = new Hono<AppEnv>();
		app.post("/", loginGuard, (c) => c.text("ok"));
		const res = await app.request(
			"/",
			{ method: "POST", headers: { "cf-turnstile-response": "good" } },
			{
				LOGIN_LIMITER: limiter(10),
				TURNSTILE_SECRET: "s",
			} as unknown as AppEnv["Bindings"],
		);
		expect(res.status).toBe(200);
		const body = spy.mock.calls[0]?.[1]?.body as URLSearchParams;
		expect(body.has("remoteip")).toBe(false);
	});

	it("AUTH-P07 skips Turnstile when secret is unset", async () => {
		const spy = mockSiteverify(Response.json({ success: false }));
		const res = await signIn({ LOGIN_LIMITER: limiter(10) });
		expect(res.status).toBe(200);
		expect(spy).not.toHaveBeenCalled();
	});

	it("AUTH-P08 fails open when limiter is unavailable", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		for (const LOGIN_LIMITER of [
			undefined,
			{
				limit: async () => {
					throw new Error("limiter down");
				},
			},
		]) {
			expect((await signIn({ LOGIN_LIMITER })).status).toBe(200);
		}
		expect(log).toHaveBeenCalledTimes(2);
		expect(JSON.stringify(log.mock.calls)).not.toContain("1.2.3.4");
	});

	it("AUTH-N11 is mounted on POST /api/auth/sign-in/email only", async () => {
		const LOGIN_LIMITER = limiter(0);
		const e = { ...env, LOGIN_LIMITER, TURNSTILE_SECRET: "s" };
		const call = (path: string, method: string) =>
			worker.fetch(
				new Request(`http://localhost${path}`, {
					method,
					headers: {
						"CF-Connecting-IP": "9.9.9.9",
						Origin: "http://localhost:5173",
					},
				}),
				e as never,
				{ waitUntil() {}, passThroughOnException() {} } as never,
			);
		expect((await call("/api/auth/sign-in/email", "POST")).status).toBe(429);
		expect((await call("/api/auth/get-session", "GET")).status).not.toBe(429);
		expect((await call("/api/auth/sign-in/email", "GET")).status).not.toBe(429);
		expect(LOGIN_LIMITER.keys).toEqual(["9.9.9.9"]);
	});
});
