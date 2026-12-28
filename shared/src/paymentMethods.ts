import { z } from "zod";

export const paymentMethodType = z.enum([
	"cash",
	"qris",
	"qris_static",
	"qris_dynamic",
	"ewallet",
	"edc",
	"manual",
]);
export type PaymentMethodType = z.infer<typeof paymentMethodType>;

export const paymentMethodConfig = z
	.object({
		qrisImageUrl: z.string().trim().max(500).optional(),
		instructions: z.string().trim().max(500).optional(),
		provider: z.string().trim().max(80).optional(),
		requiresReference: z.boolean().optional(),
	})
	.strict()
	.nullable()
	.optional();
export type PaymentMethodConfig = z.infer<typeof paymentMethodConfig>;

export const paymentMethod = z.object({
	id: z.number().int(),
	name: z.string(),
	type: paymentMethodType,
	isActive: z.boolean(),
	sortOrder: z.number().int(),
	config: z.string().nullable().optional(),
	createdAt: z.string(),
	updatedAt: z.string(),
});
export type PaymentMethod = z.infer<typeof paymentMethod>;

export const paymentMethodCreate = z.object({
	name: z.string().trim().min(1).max(80),
	type: paymentMethodType.default("manual"),
	isActive: z.boolean().default(true),
	sortOrder: z.number().int().min(0).max(1000).default(0),
	config: paymentMethodConfig,
});
export type PaymentMethodCreate = z.input<typeof paymentMethodCreate>;

export const paymentMethodUpdate = z
	.object({
		name: z.string().trim().min(1).max(80).optional(),
		type: paymentMethodType.optional(),
		isActive: z.boolean().optional(),
		sortOrder: z.number().int().min(0).max(1000).optional(),
		config: paymentMethodConfig,
	})
	.refine((v) => Object.keys(v).length > 0, {
		message: "At least one field is required",
	});
export type PaymentMethodUpdate = z.input<typeof paymentMethodUpdate>;
