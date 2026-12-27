import { describe, expect, it } from "vitest";
import { parsePaymentMethodConfig, paymentKind } from "./payment-methods";

describe("paymentKind (by method.type)", () => {
	it("returns type directly instead of name heuristics", () => {
		expect(paymentKind({ type: "cash" })).toBe("cash");
		expect(paymentKind({ type: "qris" })).toBe("qris");
		expect(paymentKind({ type: "manual" })).toBe("manual");
		expect(paymentKind(undefined)).toBe("manual");
		expect(paymentKind(null)).toBe("manual");
	});
});

describe("parsePaymentMethodConfig", () => {
	it("parses valid JSON config and handles empty/invalid input", () => {
		expect(parsePaymentMethodConfig(null)).toEqual({});
		expect(parsePaymentMethodConfig("not-json")).toEqual({});
		expect(
			parsePaymentMethodConfig(
				JSON.stringify({
					instructions: "  Transfer ke BCA 123  ",
					qrisImageUrl: "https://example.com/qris.png",
				}),
			),
		).toEqual({
			instructions: "Transfer ke BCA 123",
			qrisImageUrl: "https://example.com/qris.png",
		});
	});
});
