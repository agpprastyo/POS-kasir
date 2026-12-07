import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { rateLimit } from "../src/middleware/rateLimit";
import type { AppEnv } from "../src/types";

async function call(success: boolean) {
	const keys: string[] = [];
	const app = new Hono<AppEnv>();
	app.use("*", rateLimit);
	app.get("/", (c) => c.text("ok"));
	const RATE_LIMITER = {
		limit: async ({ key }: { key: string }) => {
			keys.push(key);
			return { success };
		},
	};
	const res = await app.request(
		"/",
		{ headers: { "CF-Connecting-IP": "1.2.3.4" } },
		{ RATE_LIMITER } as unknown as AppEnv["Bindings"],
	);
	return { res, keys };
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
});
