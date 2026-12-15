import { describe, expect, it } from "vitest";
import { miscRoutes } from "../src/routes/misc";

// Fake R2: real R2 under SELF breaks vitest-pool-workers isolated storage.
const obj = {
	body: new Uint8Array([1, 2, 3]),
	httpEtag: '"e"',
	writeHttpMetadata: (h: Headers) => h.set("content-type", "image/png"),
};
const r2 = {
	get: async (k: string) =>
		k === "branding/logo-1" || k.startsWith("backups/") ? obj : null,
};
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
