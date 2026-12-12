import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";

afterEach(() => vi.restoreAllMocks());

describe("app.onError", () => {
	it("logs one structured line without sensitive data and returns generic 500", async () => {
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});
		// Reading CORS_ORIGIN throws inside the first middleware, so onError handles it.
		const brokenEnv = {
			...env,
			get CORS_ORIGIN(): string {
				throw new TypeError("kaboom");
			},
		};
		const res = await worker.fetch(
			new Request("https://api.test/api/v1/boom?token=secret-q", {
				method: "POST",
				headers: {
					Cookie: "session=secret-cookie",
					Authorization: "Bearer secret-token",
					"cf-ray": "ray123-SIN",
				},
				body: JSON.stringify({ password: "secret-body" }),
			}),
			brokenEnv,
			{
				waitUntil() {},
				passThroughOnException() {},
			} as unknown as ExecutionContext,
		);
		expect(res.status).toBe(500);
		expect(await res.json()).toEqual({
			success: false,
			message: "Internal server error",
		});
		expect(spy).toHaveBeenCalledOnce();
		const line = String(spy.mock.calls[0]?.[0]);
		expect(JSON.parse(line)).toEqual({
			level: "error",
			requestId: "ray123-SIN",
			method: "POST",
			path: "/api/v1/boom",
			status: 500,
			name: "TypeError",
			message: "kaboom",
		});
		for (const secret of [
			"secret-q",
			"secret-cookie",
			"secret-token",
			"secret-body",
		]) {
			expect(line).not.toContain(secret);
		}
	});

	it("strips bound params from drizzle-style messages and caps length", async () => {
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});
		await worker.fetch(
			new Request("https://api.test/x"),
			{
				...env,
				get CORS_ORIGIN(): string {
					throw new Error(
						`Failed query: insert into user ...${"x".repeat(400)}\nparams: a@b.c,secret-hash`,
					);
				},
			},
			{
				waitUntil() {},
				passThroughOnException() {},
			} as unknown as ExecutionContext,
		);
		const line = String(spy.mock.calls[0]?.[0]);
		expect(line).not.toContain("secret-hash");
		expect(line).not.toContain("a@b.c");
		expect(JSON.parse(line).message).toHaveLength(300);
	});

	it("falls back to a random requestId without cf-ray", async () => {
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});
		await worker.fetch(
			new Request("https://api.test/x"),
			{
				...env,
				get CORS_ORIGIN(): string {
					throw new Error("x");
				},
			},
			{
				waitUntil() {},
				passThroughOnException() {},
			} as unknown as ExecutionContext,
		);
		expect(JSON.parse(String(spy.mock.calls[0]?.[0])).requestId).toMatch(
			/^[0-9a-f-]{36}$/,
		);
	});
});
