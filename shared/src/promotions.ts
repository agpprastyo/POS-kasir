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
	isActive: z.boolean(),
	deletedAt: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string(),
});

export type Promotion = z.infer<typeof promotion>;
export type PromotionCreate = z.input<typeof promotionCreate>;
export type PromotionUpdate = z.infer<typeof promotionUpdate>;
