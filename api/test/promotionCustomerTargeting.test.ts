import { describe, expect, it } from "vitest";
import { isCustomerEligible } from "../src/lib/promotionCustomerTargeting";

describe("isCustomerEligible", () => {
	it("allows everyone when targeting rules are empty or null", () => {
		expect(isCustomerEligible({}, null, null)).toBe(true);
		expect(
			isCustomerEligible(
				{ targetCustomerIds: null, targetCustomerGroupIds: null },
				"c1",
				null,
			),
		).toBe(true);
		expect(
			isCustomerEligible(
				{ targetCustomerIds: "[]", targetCustomerGroupIds: "[]" },
				null,
				null,
			),
		).toBe(true);
	});

	it("allows matching customer and rejects non-matching or guest", () => {
		const rule = { targetCustomerIds: JSON.stringify(["c1", "c2"]) };
		expect(isCustomerEligible(rule, "c1", null)).toBe(true);
		expect(isCustomerEligible(rule, "c3", null)).toBe(false);
		expect(isCustomerEligible(rule, null, null)).toBe(false);
	});

	it("allows matching customer group and rejects non-matching", () => {
		const rule = { targetCustomerGroupIds: JSON.stringify(["g-vip"]) };
		expect(isCustomerEligible(rule, "c1", "g-vip")).toBe(true);
		expect(isCustomerEligible(rule, "c1", "g-reg")).toBe(false);
		expect(isCustomerEligible(rule, "c1", null)).toBe(false);
	});

	it("fails closed on malformed or non-array JSON targeting values", () => {
		expect(isCustomerEligible({ targetCustomerIds: '["c1"' }, "c2", null)).toBe(
			false,
		);
		expect(isCustomerEligible({ targetCustomerIds: '"c1"' }, "c1", null)).toBe(
			false,
		);
		expect(
			isCustomerEligible({ targetCustomerIds: '{"id":"c1"}' }, "c1", null),
		).toBe(false);
		expect(
			isCustomerEligible({ targetCustomerGroupIds: "{bad" }, "c1", "g-vip"),
		).toBe(false);
	});
});
