import { z } from "zod";

export const discountType = z.enum(["percentage", "fixed"]);
export type DiscountType = z.infer<typeof discountType>;

export const PROMOTION_PERCENT_CAP = "Percentage discount must be at most 100";

/** Kolom yang boleh diubah klien (`POST`/`PUT /promotions`). */
export const promotionFields = z.object({
	name: z.string().min(1),
	description: z.string().optional(),
	discountType,
	discountValue: z.number().int().positive(),
	maxDiscountAmount: z.number().int().positive().optional(),
	minOrderAmount: z.number().int().nonnegative(),
	startDate: z.string().nullable().optional(),
	endDate: z.string().nullable().optional(),
	targetProductIds: z.string().nullable().optional(),
	targetCategoryIds: z.string().nullable().optional(),
	targetCustomerIds: z.string().nullable().optional(),
	targetCustomerGroupIds: z.string().nullable().optional(),
	buyProductId: z.string().nullable().optional(),
	buyQuantity: z.number().int().positive().nullable().optional(),
	freeProductId: z.string().nullable().optional(),
	freeQuantity: z.number().int().positive().nullable().optional(),
	daysOfWeek: z.string().nullable().optional(),
	startTime: z.string().nullable().optional(),
	endTime: z.string().nullable().optional(),
	usageLimit: z.number().int().positive().nullable().optional(),
	isActive: z.boolean(),
});

/** Body `POST /promotions`. */
export const promotionCreate = promotionFields
	.extend({
		minOrderAmount: promotionFields.shape.minOrderAmount.default(0),
		isActive: promotionFields.shape.isActive.default(true),
	})
	.refine((p) => p.discountType !== "percentage" || p.discountValue <= 100, {
		path: ["discountValue"],
		message: PROMOTION_PERCENT_CAP,
	});

/** Body `PUT /promotions/:id`: parsial; `maxDiscountAmount: null` menghapus batas. */
export const promotionUpdate = promotionFields
	.extend({ maxDiscountAmount: z.number().int().positive().nullable() })
	.partial()
	.strict()
	.refine((p) => Object.keys(p).length > 0, "At least one field is required");

/** Baris promosi di respons `GET/POST/PUT /promotions` (kolom tabel `promotions`). */
export const promotion = z.object({
	id: z.string(),
	name: z.string(),
	description: z.string().nullable(),
	discountType,
	discountValue: z.number().int(),
	maxDiscountAmount: z.number().int().nullable(),
	minOrderAmount: z.number().int(),
	startDate: z.string().nullable(),
	endDate: z.string().nullable(),
	targetProductIds: z.string().nullable(),
	targetCategoryIds: z.string().nullable(),
	targetCustomerIds: z.string().nullable(),
	targetCustomerGroupIds: z.string().nullable(),
	buyProductId: z.string().nullable(),
	buyQuantity: z.number().int().nullable(),
	freeProductId: z.string().nullable(),
	freeQuantity: z.number().int().nullable(),
	daysOfWeek: z.string().nullable(),
	startTime: z.string().nullable(),
	endTime: z.string().nullable(),
	usageLimit: z.number().int().nullable(),
	usedCount: z.number().int(),
	isActive: z.boolean(),
	deletedAt: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string(),
});

export type Promotion = z.infer<typeof promotion>;
export type PromotionCreate = z.input<typeof promotionCreate>;
export type PromotionUpdate = z.infer<typeof promotionUpdate>;
