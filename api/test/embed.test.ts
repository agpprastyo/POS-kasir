import { env } from "cloudflare:test";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import * as embed from "../src/embed";
import worker from "../src/index";
import type { AppEnv } from "../src/types";

const ctx = {
	waitUntil() {},
	passThroughOnException() {},
} as unknown as ExecutionContext;

// Mock env: only the bindings the exercised paths read.
const mockEnv = {
	CORS_ORIGIN: "https://host.test",
	RATE_LIMITER: { limit: async () => ({ success: true }) },
} as unknown as AppEnv["Bindings"];

describe("createApp (#553)", () => {
	it("exposes a stable embed surface", () => {
		expect(Object.keys(embed).sort()).toEqual([
			"FEATURE_KEYS",
			"LIMIT_KEYS",
			"OrderSyncDO",
			"assertWithinLimit",
			"can",
			"createApp",
			"handleScheduled",
			"limitOf",
			"requireFeature",
		]);
		expect(worker.scheduled).toBe(embed.handleScheduled);
	});

	it("keeps the CORS guard in the default app", async () => {
		const res = await embed.createApp().request(
			"/nope",
			{},
			{
				...mockEnv,
				CORS_ORIGIN: "*",
			},
		);
		expect(res.status).toBe(500);
	});

	it("mounts inside another Hono app and shares its env", async () => {
		const host = new Hono<AppEnv>();
		host.get("/host/ping", (c) => c.text("host"));
		host.route("/", embed.createApp());
		const ok = await host.request("/host/ping", {}, mockEnv);
		expect(await ok.text()).toBe("host");
		// The embedded api app is reachable and still enforces auth on its routes.
		const res = await host.request(
			"/api/v1/products",
			{ headers: { Origin: "https://host.test" } },
			env,
			ctx,
		);
		expect(res.status).toBe(401);
	});

	it("runs featureResolver, extra middleware and extra routes", async () => {
		const seen: string[] = [];
		const app = embed.createApp({
			featureResolver: () => ({ beta: true }),
			middleware: [
				async (c, next) => {
					seen.push(`mw:${c.var.features?.beta}`);
					await next();
				},
			],
			routes: (a) => a.get("/ext/hello", (c) => c.json(c.var.features ?? {})),
		});
		const res = await app.request("/ext/hello", {}, mockEnv);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ beta: true });
		expect(seen).toEqual(["mw:true"]);
		expect((await app.request("/healthz", {}, mockEnv)).status).not.toBe(404);
	});

	it("leaves features unset without a resolver", async () => {
		const app = embed.createApp({
			routes: (a) =>
				a.get("/ext/f", (c) => c.json({ f: c.var.features ?? null })),
		});
		const res = await app.request("/ext/f", {}, mockEnv);
		expect(await res.json()).toEqual({ f: null });
	});
});
