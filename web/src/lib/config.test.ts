import { describe, expect, it } from "vitest";
import { formatAppVersion } from "@/lib/config";

describe("formatAppVersion", () => {
	it("prefixes bare semver with v", () => {
		expect(formatAppVersion("0.5.0")).toBe("v0.5.0");
	});
	it("keeps v-prefixed tags, strips surrounding space", () => {
		expect(formatAppVersion(" v1.2.3 ")).toBe("v1.2.3");
	});
	it("falls back to dev when unset, empty, or dev", () => {
		for (const raw of [undefined, null, "", "  ", "dev"]) {
			expect(formatAppVersion(raw)).toBe("dev");
		}
	});
});
