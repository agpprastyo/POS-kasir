import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const voucherRoutes = new Hono<AppEnv>();

voucherRoutes.use("*", requireAuth);

const createVoucherBody = z.object({
	code: z
		.string()
		.trim()
		.min(2)
		.max(40)
		.transform((v) => v.toUpperCase()),
	description: z.string().trim().max(255).optional(),
	discountType: z.enum(["percentage", "fixed"]),
	discountValue: z.number().int().positive(),
	maxDiscountAmount: z.number().int().positive().optional(),
	minOrderAmount: z.number().int().min(0).default(0),
	usageLimit: z.number().int().positive().optional(),
	perCustomerLimit: z.number().int().positive().optional(),
	targetProductIds: z.string().nullable().optional(),
	targetCategoryIds: z.string().nullable().optional(),
	targetCustomerIds: z.string().nullable().optional(),
	targetCustomerGroupIds: z.string().nullable().optional(),
	startDate: z.string().trim().min(1).max(32).optional(),
	endDate: z.string().trim().min(1).max(32).optional(),
	isActive: z.boolean().default(true),
});

const validateVoucherBody = z.object({
	code: z
		.string()
		.trim()
		.min(1)
		.max(40)
		.transform((v) => v.toUpperCase()),
	orderAmount: z.number().int().min(0),
});

function computeDiscount(
	v: {
		discountType: "percentage" | "fixed";
		discountValue: number;
		maxDiscountAmount: number | null;
	},
	orderAmount: number,
): number {
	const raw =
		v.discountType === "percentage"
			? Math.floor((orderAmount * v.discountValue) / 100)
			: v.discountValue;
	const capped =
		v.maxDiscountAmount !== null ? Math.min(raw, v.maxDiscountAmount) : raw;
	return Math.max(0, Math.min(capped, orderAmount));
}

voucherRoutes.get("/", requirePermission("promotion.read"), async (c) => {
	const db = createWorkspaceDb(c);
	const rows = await db
		.select()
		.from(schema.vouchers)
		.where(isNull(schema.vouchers.deletedAt))
		.orderBy(desc(schema.vouchers.createdAt));
	return ok(c, rows);
});

voucherRoutes.post("/", requirePermission("promotion.create"), async (c) => {
	const parsed = createVoucherBody.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success) {
		return fail(c, "Invalid voucher payload", 400);
	}
	const data = parsed.data;
	if (data.discountType === "percentage" && data.discountValue > 100) {
		return fail(c, "Percentage discount cannot exceed 100", 400);
	}
	const db = createWorkspaceDb(c);
	const [dup] = await db
		.select({ id: schema.vouchers.id })
		.from(schema.vouchers)
		.where(eq(schema.vouchers.code, data.code))
		.limit(1);
	if (dup) {
		return fail(c, "Voucher code already exists", 409);
	}

	const id = crypto.randomUUID();
	await db.insert(schema.vouchers).values({
		id,
		code: data.code,
		description: data.description ?? null,
		discountType: data.discountType,
		discountValue: data.discountValue,
		maxDiscountAmount: data.maxDiscountAmount ?? null,
		minOrderAmount: data.minOrderAmount,
		usageLimit: data.usageLimit ?? null,
		usedCount: 0,
		perCustomerLimit: data.perCustomerLimit ?? null,
		targetProductIds: data.targetProductIds ?? null,
		targetCategoryIds: data.targetCategoryIds ?? null,
		targetCustomerIds: data.targetCustomerIds ?? null,
		targetCustomerGroupIds: data.targetCustomerGroupIds ?? null,
		startDate: data.startDate ?? null,
		endDate: data.endDate ?? null,
		isActive: data.isActive,
	});

	logActivity(c, {
		action: "CREATE",
		entity: "PROMOTION",
		entityId: id,
		details: { code: data.code, discountType: data.discountType },
	});

	return created(
		c,
		{
			id,
			...data,
			usedCount: 0,
		},
		"Voucher created",
	);
});

voucherRoutes.post("/validate", requirePermission("pos.use"), async (c) => {
	const parsed = validateVoucherBody.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success) {
		return fail(c, "Invalid voucher validation payload", 400);
	}
	const { code, orderAmount } = parsed.data;
	const db = createWorkspaceDb(c);
	const [voucher] = await db
		.select()
		.from(schema.vouchers)
		.where(
			and(eq(schema.vouchers.code, code), isNull(schema.vouchers.deletedAt)),
		)
		.limit(1);

	if (!voucher?.isActive) {
		return fail(c, "Voucher not found or inactive", 404);
	}
	const nowMs = Date.now();
	if (voucher.startDate && nowMs < Date.parse(voucher.startDate)) {
		return fail(c, "Voucher is not yet valid", 400);
	}
	const end = voucher.endDate && Date.parse(voucher.endDate);
	const endMs = end && voucher.endDate?.length === 10 ? end + 86_400_000 : end;
	if (endMs && nowMs >= endMs) {
		return fail(c, "Voucher has expired", 400);
	}
	if (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit) {
		return fail(c, "Voucher usage limit reached", 400);
	}
	if (orderAmount < voucher.minOrderAmount) {
		return fail(c, "Order amount does not meet voucher minimum", 400);
	}

	const discountAmount = computeDiscount(voucher, orderAmount);
	return ok(c, {
		voucherId: voucher.id,
		code: voucher.code,
		discountType: voucher.discountType,
		discountValue: voucher.discountValue,
		discountAmount,
		finalAmount: Math.max(0, orderAmount - discountAmount),
	});
});
