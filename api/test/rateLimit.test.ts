import { env } from "cloudflare:test";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { rateLimit } from "../src/middleware/rateLimit";
import type { AppEnv } from "../src/types";

function request(RATE_LIMITER: unknown) {
	const app = new Hono<AppEnv>();
	app.use("*", rateLimit);
	app.get("/", (c) => c.text("ok"));
	return app.request("/", { headers: { "CF-Connecting-IP": "1.2.3.4" } }, {
		RATE_LIMITER,
	} as unknown as AppEnv["Bindings"]);
}

async function call(success: boolean) {
	const keys: string[] = [];
	const res = await request({
		limit: async ({ key }: { key: string }) => {
			keys.push(key);
			return { success };
		},
	});
	return { res, keys };
}

async function expectFailOpen(RATE_LIMITER: unknown) {
	const spy = vi.spyOn(console, "error").mockImplementation(() => {});
	const res = await request(RATE_LIMITER);
	expect(res.status).toBe(200);
	expect(spy).toHaveBeenCalledOnce();
	expect(JSON.stringify(spy.mock.calls)).not.toContain("1.2.3.4");
	spy.mockRestore();
}

describe("rateLimit middleware", () => {
	it("returns 429 when binding denies", async () => {
		const { res, keys } = await call(false);
		expect(res.status).toBe(429);
		expect(await res.json()).toEqual({
			success: false,
			message: "Too many requests, please try again later",
		});
		expect(keys).toEqual(["1.2.3.4"]);
	});
	it("continues when binding allows", async () => {
		const { res } = await call(true);
		expect(res.status).toBe(200);
	});
	it("fails open when binding is undefined", async () => {
		await expectFailOpen(undefined);
	});
	it("fails open when limit() throws", async () => {
		await expectFailOpen({
			limit: async () => {
				throw new Error("limiter down");
			},
		});
	});
});

describe("rateLimit mount", () => {
	it("SEC-N03 a real /api/v1/* request through worker.fetch is 429 when RATE_LIMITER denies", async () => {
		const keys: string[] = [];
		const RATE_LIMITER = {
			limit: async ({ key }: { key: string }) => {
				keys.push(key);
				return { success: false };
			},
		};
		const res = await worker.fetch(
			new Request("http://localhost/api/v1/shifts/current", {
				headers: { "CF-Connecting-IP": "9.9.9.9" },
			}),
			{ ...env, RATE_LIMITER } as never,
			{ waitUntil() {}, passThroughOnException() {} } as never,
		);
		expect(res.status).toBe(429);
		expect(keys).toEqual(["9.9.9.9"]);
	});
});
