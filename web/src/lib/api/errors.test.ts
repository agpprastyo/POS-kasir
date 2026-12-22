import { describe, expect, it } from "vitest";
import { apiErrorCode, apiErrorMessage, isForbiddenError } from "./errors";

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

describe("apiErrorMessage", () => {
	it("reads message from the shared error envelope", () => {
		const data = { success: false, message: "Validation error" };
		expect(apiErrorMessage({ response: { data } })).toBe("Validation error");
		expect(apiErrorMessage({ response: { data: "x" } })).toBeUndefined();
		expect(apiErrorMessage(null)).toBeUndefined();
	});
});

describe("apiErrorCode", () => {
	it("reads details.code from the error envelope", () => {
		const data = { success: false, message: "m", details: { code: "X" } };
		expect(apiErrorCode({ response: { data } })).toBe("X");
		expect(
			apiErrorCode({ response: { data: { details: {} } } }),
		).toBeUndefined();
		expect(
			apiErrorCode({ response: { data: { details: null } } }),
		).toBeUndefined();
		expect(apiErrorCode(null)).toBeUndefined();
	});
});
