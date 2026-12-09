import { promotionCreate, promotionUpdate } from "@pos-kasir/shared";
import { describe, expect, it } from "vitest";
import { toPromotionPayload, toPromotionUpdatePayload } from "./payload";

const base = {
	name: "Promo",
	description: "",
	discountType: "percentage" as const,
	discountValue: 10,
	maxDiscountAmount: 5000,
	minOrderAmount: 0,
	isActive: true,
};

describe("promotion payloads", () => {
	it("create body: cap is percentage only, 0 = no cap, passes the shared schema", () => {
		const fixed = toPromotionPayload({
			...base,
			description: " ",
			discountType: "fixed",
			discountValue: 5000,
			minOrderAmount: 10000,
			isActive: false,
		});
		expect(fixed).toStrictEqual({
			name: "Promo",
			description: undefined,
			discountType: "fixed",
			discountValue: 5000,
			maxDiscountAmount: undefined,
			minOrderAmount: 10000,
			isActive: false,
		});
		expect(promotionCreate.safeParse(fixed).success).toBe(true);
		expect(toPromotionPayload(base).maxDiscountAmount).toBe(5000);
		expect(
			toPromotionPayload({ ...base, maxDiscountAmount: 0 }).maxDiscountAmount,
		).toBeUndefined();
	});

	it("update body: changed fields only, cleared cap is null, passes the shared schema", () => {
		expect(toPromotionUpdatePayload(base, base)).toStrictEqual({});
		expect(
			toPromotionUpdatePayload({ ...base, isActive: false }, base),
		).toStrictEqual({ isActive: false });
		const body = toPromotionUpdatePayload(
			{ ...base, discountValue: 20, maxDiscountAmount: 0 },
			base,
		);
		expect(body).toStrictEqual({ discountValue: 20, maxDiscountAmount: null });
		expect(promotionUpdate.safeParse(body).success).toBe(true);
	});
});
