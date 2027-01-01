import { describe, expect, test } from "bun:test";
import { resolveAppVersion } from "./version.ts";

describe("landing app version", () => {
	test("uses the exact tag for a tagged release build", () => {
		expect(resolveAppVersion("v0.9.1", "v0.9.0", "0.5.0")).toBe("v0.9.1");
	});

	test("uses the latest published release tag for an untagged build", () => {
		expect(resolveAppVersion(undefined, "v0.9.1", "0.5.0")).toBe("v0.9.1");
	});

	test("falls back to package version when no tags are available", () => {
		expect(resolveAppVersion(undefined, undefined, "0.5.0")).toBe("v0.5.0");
	});
});
