import { describe, expect, it, vi } from "vitest";
import {
	assetKey,
	deleteAsset,
	getAsset,
	getReportExport,
	putReportExport,
	reportExportKey,
	uploadAsset,
	validateImageUpload,
} from "../src/lib/storage";
import { PUBLIC_ASSET_PREFIXES } from "../src/routes/misc";

function createMockR2() {
	const store = new Map<string, { body: unknown; options?: unknown }>();
	return {
		store,
		put: vi.fn(async (key: string, body: unknown, options?: unknown) => {
			store.set(key, { body, options });
		}),
		get: vi.fn(async (key: string) => store.get(key) ?? null),
		delete: vi.fn(async (key: string) => {
			store.delete(key);
		}),
	} as unknown as R2Bucket & {
		store: Map<string, { body: unknown; options?: unknown }>;
	};
}

describe("R2 report exports (#343)", () => {
	it("namespaces private export keys per workspace and sanitizes filenames", () => {
		expect(reportExportKey("default", "sales-2026.csv")).toBe(
			"exports/sales-2026.csv",
		);
		expect(reportExportKey("ws-abc", "../secret/report.csv")).toBe(
			"workspaces/ws-abc/exports/.._secret_report.csv",
		);
	});

	it("keeps exports/ out of PUBLIC_ASSET_PREFIXES so exports are never public", () => {
		expect(PUBLIC_ASSET_PREFIXES).not.toContain("exports/");
		expect(PUBLIC_ASSET_PREFIXES).toContain("products/");
		expect(PUBLIC_ASSET_PREFIXES).toContain("branding/");
	});
});

describe("storage helpers", () => {
	it("validates image type and max size", () => {
		const valid = new File([new Uint8Array(10)], "a.png", {
			type: "image/png",
		});
		expect(validateImageUpload(valid)).toBeNull();

		const badType = new File([new Uint8Array(10)], "a.txt", {
			type: "text/plain",
		});
		expect(validateImageUpload(badType)).toContain("Invalid file type");

		const tooLarge = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "b.jpg", {
			type: "image/jpeg",
		});
		expect(validateImageUpload(tooLarge)).toContain("File too large");
	});

	it("builds workspace-scoped asset keys and rejects missing workspaceId", () => {
		expect(() => assetKey(undefined, "products/1.png")).toThrow(
			"workspaceId not set on request context",
		);
		expect(assetKey("default", "products/1.png")).toBe("products/1.png");
		expect(assetKey("ws-1", "products/1.png")).toBe(
			"workspaces/ws-1/products/1.png",
		);
	});

	it("uploads, reads, and deletes assets", async () => {
		const r2 = createMockR2();
		const body = new TextEncoder().encode("img").buffer as ArrayBuffer;
		const res = await uploadAsset(
			r2,
			"ws-1",
			"products/p1.webp",
			body,
			"image/webp",
		);
		expect(res).toEqual({
			key: "workspaces/ws-1/products/p1.webp",
			url: "/api/v1/assets/workspaces/ws-1/products/p1.webp",
		});
		expect(await getAsset(r2, res.key)).not.toBeNull();
		await deleteAsset(r2, res.key);
		expect(await getAsset(r2, res.key)).toBeNull();
	});

	it("stores and reads sanitized report exports", async () => {
		const r2 = createMockR2();
		const { key } = await putReportExport(
			r2,
			"ws-2",
			"laporan mei/2026.csv",
			"a,b\n1,2",
			"text/csv",
		);
		expect(key).toBe("workspaces/ws-2/exports/laporan_mei_2026.csv");
		expect(await getReportExport(r2, "ws-2", "laporan mei/2026.csv")).not.toBe(
			null,
		);
		expect(await getReportExport(r2, "ws-2", "missing.csv")).toBeNull();
	});
});
