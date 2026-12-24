import type { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	assertWithinLimit,
	type CreateAppOptions,
	can,
	createApp,
	limitOf,
	requireFeature,
	type WorkspaceFeatures,
} from "../src/embed";
import type { AppEnv } from "../src/types";

const mockEnv = {
	CORS_ORIGIN: "https://host.test",
	RATE_LIMITER: { limit: async () => ({ success: true }) },
} as unknown as AppEnv["Bindings"];

const get = (app: Hono<AppEnv>, path: string) => app.request(path, {}, mockEnv);

// Stands in for requireAuth: sets the workspace, then exposes the helpers on host routes.
function build(
	workspaceFeatures?: CreateAppOptions["workspaceFeatures"],
	workspaceId: string | undefined = "ws-1",
) {
	return createApp({
		workspaceFeatures,
		middleware: [
			async (c, next) => {
				const id = c.req.header("x-test-ws") ?? workspaceId;
				if (id) c.set("workspaceId", id);
				await next();
			},
		],
		routes: (a) => {
			a.get("/ext/gated", requireFeature("reports.export"), (c) =>
				c.text("ok"),
			);
			a.get("/ext/free", (c) => c.text("free"));
			a.get("/ext/limit", async (c) => {
				const denied = await assertWithinLimit(c, "products", 2);
				return denied ?? c.text("ok");
			});
			a.get("/ext/count/:n", async (c) => {
				const denied = await assertWithinLimit(
					c,
					"products",
					Number(c.req.param("n")),
				);
				return denied ?? c.text("ok");
			});
			a.get("/ext/probe", async (c) =>
				c.json({
					a: await can(c, "reports.export"),
					b: await can(c, "activity_log"),
					l: (await limitOf(c, "users")) ?? null,
				}),
			);
		},
	});
}

afterEach(() => vi.restoreAllMocks());

describe("workspaceFeatures contract (#625)", () => {
	it("allows everything and has no limits when unset", async () => {
		const app = build();
		expect((await get(app, "/ext/gated")).status).toBe(200);
		expect((await get(app, "/ext/limit")).status).toBe(200);
		expect(await (await get(app, "/ext/probe")).json()).toEqual({
			a: true,
			b: true,
			l: null,
		});
	});

	it("denies a disabled flag with 403 feature_disabled", async () => {
		const app = build(() => ({ flags: { "reports.export": false } }));
		const res = await get(app, "/ext/gated");
		expect(res.status).toBe(403);
		expect(await res.json()).toMatchObject({
			success: false,
			details: { code: "feature_disabled", feature: "reports.export" },
		});
		expect((await get(app, "/ext/free")).status).toBe(200);
	});

	it("denies at the limit with 403 limit_reached, allows below it", async () => {
		const at = build(() => ({ limits: { products: 2 } }));
		const res = await get(at, "/ext/limit");
		expect(res.status).toBe(403);
		expect(await res.json()).toMatchObject({
			details: { code: "limit_reached", limit: "products" },
		});
		const below = build(() => ({ limits: { products: 3 } }));
		expect((await get(below, "/ext/limit")).status).toBe(200);
	});

	it("calls the resolver once per request with the workspace id, lazily", async () => {
		const resolver = vi.fn((_id: string) => ({
			flags: { activity_log: false },
			limits: { users: 5 },
		}));
		const app = build(resolver);
		expect(await (await get(app, "/ext/probe")).json()).toEqual({
			a: true,
			b: false,
			l: 5,
		});
		expect(resolver).toHaveBeenCalledTimes(1);
		expect(resolver.mock.calls[0]?.[0]).toBe("ws-1");
		await get(app, "/ext/free");
		expect(resolver).toHaveBeenCalledTimes(1);
	});

	it("fails open and logs one line when the resolver throws", async () => {
		const err = vi.spyOn(console, "error").mockImplementation(() => {});
		const app = build(() => {
			throw new Error("secret-user@example.com");
		});
		expect((await get(app, "/ext/gated")).status).toBe(200);
		const rejected = build(async () => {
			throw new Error("boom");
		});
		expect((await get(rejected, "/ext/limit")).status).toBe(200);
		expect(err).toHaveBeenCalledTimes(2);
		expect(JSON.stringify(err.mock.calls)).not.toContain("secret");
		expect(err.mock.calls[0]?.[0]).toContain("workspace=ws-1 reason=throw");
	});

	it("fails open on a null or non-object result and logs the reason", async () => {
		const err = vi.spyOn(console, "error").mockImplementation(() => {});
		for (const bad of [null, "x", 7]) {
			const app = build(() => bad as unknown as WorkspaceFeatures);
			expect((await get(app, "/ext/gated")).status).toBe(200);
			expect((await get(app, "/ext/count/99")).status).toBe(200);
		}
		expect(err).toHaveBeenCalledTimes(6); // one per request, 2 requests x 3 apps
		expect(err.mock.calls[0]?.[0]).toContain("reason=invalid result");
	});

	it("fails open on timeout, logs it, and leaves no timer behind", async () => {
		const err = vi.spyOn(console, "error").mockImplementation(() => {});
		vi.useFakeTimers();
		try {
			const fast = build(() => ({}));
			expect((await get(fast, "/ext/gated")).status).toBe(200);
			expect(vi.getTimerCount()).toBe(0);
			expect(err).not.toHaveBeenCalled();

			const app = build(() => new Promise(() => {}));
			const pending = get(app, "/ext/gated");
			await vi.advanceTimersByTimeAsync(5000);
			expect((await pending).status).toBe(200);
			expect(vi.getTimerCount()).toBe(0);
			expect(err).toHaveBeenCalledTimes(1);
			expect(err.mock.calls[0]?.[0]).toContain("workspace=ws-1 reason=timeout");
		} finally {
			vi.useRealTimers();
		}
	});

	it("handles limit edge values", async () => {
		const status = async (limit: unknown, n: number) =>
			(
				await get(
					build(
						() =>
							({ limits: { products: limit } }) as unknown as WorkspaceFeatures,
					),
					`/ext/count/${n}`,
				)
			).status;
		expect(await status(0, 0)).toBe(403);
		expect(await status(-1, 0)).toBe(403);
		expect(await status(Number.NaN, 5)).toBe(200);
		expect(await status(Number.POSITIVE_INFINITY, 1e9)).toBe(200);
		expect(await status(2.5, 2)).toBe(200);
		expect(await status(2.5, 3)).toBe(403);
	});

	it("denies only on the boolean false", async () => {
		for (const v of [0, null, "false"]) {
			const app = build(
				() =>
					({ flags: { "reports.export": v } }) as unknown as WorkspaceFeatures,
			);
			expect((await get(app, "/ext/gated")).status).toBe(200);
		}
	});

	it("keeps parallel requests of different workspaces apart", async () => {
		// ws-a only settles after ws-b has been resolved, so the two requests overlap.
		let releaseA: () => void = () => {};
		const gateA = new Promise<void>((r) => {
			releaseA = r;
		});
		const resolver = vi.fn(async (id: string) => {
			if (id === "ws-a") await gateA;
			else releaseA();
			return { flags: { "reports.export": id !== "ws-a" } };
		});
		const app = build(resolver);
		const req = (id: string) =>
			app.request("/ext/gated", { headers: { "x-test-ws": id } }, mockEnv);
		const [a, b] = await Promise.all([req("ws-a"), req("ws-b")]);
		expect(a.status).toBe(403);
		expect(b.status).toBe(200);
		expect(resolver.mock.calls.map((x) => x[0]).sort()).toEqual([
			"ws-a",
			"ws-b",
		]);
	});

	it("ignores unknown keys and bad values", async () => {
		const app = build(
			() =>
				({
					flags: { "nope.nothing": false },
					limits: { users: "x", extra: 1 },
				}) as unknown as WorkspaceFeatures,
		);
		expect(await (await get(app, "/ext/probe")).json()).toEqual({
			a: true,
			b: true,
			l: null,
		});
	});

	it("answers defaults and logs the path once per request when used before workspaceId is set", async () => {
		const err = vi.spyOn(console, "error").mockImplementation(() => {});
		const resolver = vi.fn(() => ({ flags: { "reports.export": false } }));
		const app = build(resolver, "");
		expect((await get(app, "/ext/probe")).status).toBe(200);
		expect(resolver).not.toHaveBeenCalled();
		expect(err).toHaveBeenCalledTimes(1);
		expect(err.mock.calls[0]?.[0]).toContain("path=/ext/probe");
		expect((await get(app, "/ext/gated")).status).toBe(200);
		expect(err).toHaveBeenCalledTimes(2);
	});

	it("does not log without a resolver", async () => {
		const err = vi.spyOn(console, "error").mockImplementation(() => {});
		expect((await get(build(undefined, ""), "/ext/gated")).status).toBe(200);
		expect(err).not.toHaveBeenCalled();
	});

	it("keeps resolvers of separate apps apart", async () => {
		const a = build(() => ({ flags: { "reports.export": false } }));
		const b = build();
		expect((await get(a, "/ext/gated")).status).toBe(403);
		expect((await get(b, "/ext/gated")).status).toBe(200);
	});
});
