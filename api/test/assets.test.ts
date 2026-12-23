import { describe, expect, it } from "vitest";
import { miscRoutes, PUBLIC_ASSET_PREFIXES } from "../src/routes/misc";

// Fake R2: real R2 under SELF breaks vitest-pool-workers isolated storage.
const obj = {
	body: new Uint8Array([1, 2, 3]),
	httpEtag: '"e"',
	writeHttpMetadata: (h: Headers) => h.set("content-type", "image/png"),
};
// Serves every key except "branding/nope": only the route allowlist can produce a 404.
const r2 = { get: async (k: string) => (k === "branding/nope" ? null : obj) };
const get = (path: string) => miscRoutes.request(path, {}, { R2: r2 });

describe("asset serving", () => {
	// PNTC: ASSET-P01
	it("serves /api/v1/assets and legacy /assets with hardened headers", async () => {
		for (const p of [
			"/api/v1/assets/branding/logo-1",
			"/assets/branding/logo-1",
		]) {
			const res = await get(p);
			expect(res.status).toBe(200);
			expect(res.headers.get("content-type")).toBe("image/png");
			expect(res.headers.get("x-content-type-options")).toBe("nosniff");
			expect(res.headers.get("content-security-policy")).toBe(
				"default-src 'none'",
			);
			expect(res.headers.get("cache-control")).toContain("max-age=31536000");
		}
	});

	// PNTC: ASSET-N01
	it("unknown key returns 404", async () => {
		expect((await get("/api/v1/assets/branding/nope")).status).toBe(404);
	});
});

describe("backups are never served as assets", () => {
	// PNTC: ASSET-N02
	it("ASSET-N02 backups/ keys return 404 on /api/v1/assets and /assets even when the object exists", async () => {
		for (const p of [
			"/api/v1/assets/backups/daily/2026-06-17.sql.gz.enc",
			"/assets/backups/daily/2026-06-17.sql.gz.enc",
			"/api/v1/assets/backups/weekly/2026-06-14.sql.gz.enc",
		]) {
			const res = await get(p);
			expect(res.status).toBe(404);
			expect(res.headers.get("cache-control") ?? "").not.toContain("max-age");
		}
	});
});

describe("assets route is deny-by-default", () => {
	// PNTC: ASSET-P02
	it("ASSET-P02 serves every public prefix on both paths", async () => {
		for (const prefix of PUBLIC_ASSET_PREFIXES) {
			for (const base of ["/api/v1/assets/", "/assets/"]) {
				expect((await get(`${base}${prefix}x`)).status).toBe(200);
			}
		}
	});

	// PNTC: ASSET-N03
	it("ASSET-N03 non-allowlisted prefixes return 404 on both paths even when the object exists", async () => {
		for (const key of [
			"exports/x",
			"random/x",
			"x",
			"../backups/x",
			"Products/x",
			"workspaces/ws-1/backups/daily/x",
			"workspaces/ws-1/exports/x",
		]) {
			for (const base of ["/api/v1/assets/", "/assets/"]) {
				const res = await get(`${base}${key}`);
				expect(res.status).toBe(404);
				expect(res.headers.get("cache-control") ?? "").not.toContain("max-age");
			}
		}
	});

	// PNTC: ASSET-N04
	it("ASSET-N04 every uploadAsset key prefix in api/src is in the allowlist", () => {
		const srcs = import.meta.glob<string>("../src/**/*.ts", {
			query: "?raw",
			import: "default",
			eager: true,
		});
		const callers = Object.entries(srcs).filter(
			([f, src]) =>
				!f.endsWith("/lib/storage.ts") && /\buploadAsset\(/.test(src),
		);
		expect(callers.length).toBeGreaterThan(0);
		for (const [file, src] of callers) {
			const prefixes = [...src.matchAll(/key\s*=\s*`([a-z0-9_-]+\/)/gi)].map(
				(m) => m[1],
			);
			// No `key = \`prefix/...\`` literal: make the author declare the prefix explicitly.
			expect(prefixes.length, file).toBeGreaterThan(0);
			for (const p of prefixes)
				expect(PUBLIC_ASSET_PREFIXES, file).toContain(p);
		}
	});
});
