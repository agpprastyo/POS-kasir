import { describe, expect, it } from "vitest";
import { reportExportKey } from "../src/lib/storage";
import { PUBLIC_ASSET_PREFIXES } from "../src/routes/misc";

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
