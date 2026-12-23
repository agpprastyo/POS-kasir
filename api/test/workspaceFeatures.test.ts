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
				if (workspaceId) c.set("workspaceId", workspaceId);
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
	});

	it("fails open when the resolver times out", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.useFakeTimers();
		try {
			const app = build(() => new Promise(() => {}));
			const pending = get(app, "/ext/gated");
			await vi.advanceTimersByTimeAsync(5000);
			expect((await pending).status).toBe(200);
		} finally {
			vi.useRealTimers();
		}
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

	it("does not call the resolver without a workspace", async () => {
		const resolver = vi.fn(() => ({ flags: { "reports.export": false } }));
		const app = build(resolver, "");
		expect((await get(app, "/ext/gated")).status).toBe(200);
		expect(resolver).not.toHaveBeenCalled();
	});

	it("keeps resolvers of separate apps apart", async () => {
		const a = build(() => ({ flags: { "reports.export": false } }));
		const b = build();
		expect((await get(a, "/ext/gated")).status).toBe(403);
		expect((await get(b, "/ext/gated")).status).toBe(200);
	});
});
