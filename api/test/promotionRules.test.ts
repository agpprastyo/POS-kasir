import { describe, expect, it } from "vitest";
import {
	calculateBogoDiscount,
	calculateProductPromotionDiscount,
} from "../src/lib/promotionRules";

describe("calculateProductPromotionDiscount", () => {
	const cart = [
		{ productId: "prod-a", unitPrice: 100_000, quantity: 2 },
		{ productId: "prod-b", unitPrice: 50_000, quantity: 1 },
	];

	it("applies order-level percentage discount with max cap", () => {
		const discount = calculateProductPromotionDiscount(cart, {
			discountType: "percentage",
			discountValue: 10,
			maxDiscountAmount: 20_000,
		});
		expect(discount).toBe(20_000);
	});

	it("applies percentage discount only to target products with cap", () => {
		const discount = calculateProductPromotionDiscount(cart, {
			discountType: "percentage",
			discountValue: 10,
			maxDiscountAmount: 25_000,
			targetProductIds: ["prod-a"],
		});
		expect(discount).toBe(20_000);
	});

	it("returns 0 when minOrderAmount is not met", () => {
		const discount = calculateProductPromotionDiscount(cart, {
			discountType: "fixed",
			discountValue: 10_000,
			minOrderAmount: 300_000,
		});
		expect(discount).toBe(0);
	});

	it("returns 0 when target product is not in cart", () => {
		const discount = calculateProductPromotionDiscount(cart, {
			discountType: "fixed",
			discountValue: 15_000,
			targetProductIds: ["prod-c"],
		});
		expect(discount).toBe(0);
	});
});

describe("calculateBogoDiscount", () => {
	it("calculates buy 2 product A get 1 product B free", () => {
		const cart = [
			{ productId: "prod-a", unitPrice: 25_000, quantity: 4 },
			{ productId: "prod-b", unitPrice: 15_000, quantity: 2 },
		];
		const discount = calculateBogoDiscount(cart, {
			buyProductId: "prod-a",
			buyQuantity: 2,
			freeProductId: "prod-b",
			freeQuantity: 1,
		});
		expect(discount).toBe(30_000);
	});

	it("caps free units by quantity present in cart", () => {
		const cart = [
			{ productId: "prod-a", unitPrice: 25_000, quantity: 4 },
			{ productId: "prod-b", unitPrice: 15_000, quantity: 1 },
		];
		const discount = calculateBogoDiscount(cart, {
			buyProductId: "prod-a",
			buyQuantity: 2,
			freeProductId: "prod-b",
			freeQuantity: 1,
		});
		expect(discount).toBe(15_000);
	});

	it("handles same-product BOGO (buy 2 get 1 free)", () => {
		const cart = [{ productId: "prod-a", unitPrice: 20_000, quantity: 3 }];
		const discount = calculateBogoDiscount(cart, {
			buyProductId: "prod-a",
			buyQuantity: 2,
			freeProductId: "prod-a",
			freeQuantity: 1,
		});
		expect(discount).toBe(20_000);
	});

	it("returns 0 when buy quantity is below threshold", () => {
		const cart = [
			{ productId: "prod-a", unitPrice: 25_000, quantity: 1 },
			{ productId: "prod-b", unitPrice: 15_000, quantity: 1 },
		];
		const discount = calculateBogoDiscount(cart, {
			buyProductId: "prod-a",
			buyQuantity: 2,
			freeProductId: "prod-b",
			freeQuantity: 1,
		});
		expect(discount).toBe(0);
	});
});
