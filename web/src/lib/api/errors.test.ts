import { describe, expect, it } from "vitest";
import { isForbiddenError } from "./errors";

describe("isForbiddenError", () => {
	it("detects axios-style and plain 403", () => {
		expect(isForbiddenError({ response: { status: 403 } })).toBe(true);
		expect(isForbiddenError({ status: 403 })).toBe(true);
	});
	it("ignores other statuses and non-errors", () => {
		expect(isForbiddenError({ response: { status: 500 } })).toBe(false);
		expect(isForbiddenError({ response: { status: 401 } })).toBe(false);
		expect(isForbiddenError(new Error("x"))).toBe(false);
		expect(isForbiddenError(null)).toBe(false);
	});
});
