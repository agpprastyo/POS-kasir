import { describe, expect, it } from "vitest";
import {
	calculateCategoryPromotionDiscount,
	hasRemainingQuota,
} from "../src/lib/promotionCategoryQuota";

describe("hasRemainingQuota", () => {
	it("returns true when usageLimit is null or unlimited", () => {
		expect(hasRemainingQuota({ usageLimit: null, usedCount: 100 })).toBe(true);
	});

	it("returns false once usedCount reaches usageLimit", () => {
		expect(hasRemainingQuota({ usageLimit: 10, usedCount: 9 })).toBe(true);
		expect(hasRemainingQuota({ usageLimit: 10, usedCount: 10 })).toBe(false);
	});
});

describe("calculateCategoryPromotionDiscount", () => {
	const cart = [
		{ categoryId: "cat-drink", unitPrice: 25_000, quantity: 2 },
		{ categoryId: "cat-food", unitPrice: 50_000, quantity: 1 },
	];

	it("applies percentage discount only to matching categories with cap", () => {
		expect(
			calculateCategoryPromotionDiscount(
				cart,
				["cat-drink"],
				"percentage",
				20,
				8_000,
			),
		).toBe(8_000);
	});

	it("returns 0 when no cart line matches category", () => {
		expect(
			calculateCategoryPromotionDiscount(cart, ["cat-merch"], "fixed", 10_000),
		).toBe(0);
	});
});
