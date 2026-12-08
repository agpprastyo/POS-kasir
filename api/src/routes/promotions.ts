import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requireRole } from "../middleware/auth";
import type { AppEnv } from "../types";

export const promotionRoutes = new Hono<AppEnv>();

promotionRoutes.use("*", requireAuth);

promotionRoutes.get("/", async (c) => {
	const db = createDb(c.env.DB);
	const rows = await db
		.select()
		.from(schema.promotions)
		.where(isNull(schema.promotions.deletedAt));
	return ok(c, rows);
});

const promoFields = z.object({
	name: z.string().min(1),
	description: z.string().optional(),
	discountType: z.enum(["percentage", "fixed"]),
	discountValue: z.number().int().positive(),
	maxDiscountAmount: z.number().int().positive().optional(),
	minOrderAmount: z.number().int().nonnegative(),
	isActive: z.boolean(),
});

const PERCENT_CAP = "Percentage discount must be at most 100";

const promoSchema = promoFields
	.extend({
		minOrderAmount: promoFields.shape.minOrderAmount.default(0),
		isActive: promoFields.shape.isActive.default(true),
	})
	.refine((p) => p.discountType !== "percentage" || p.discountValue <= 100, {
		path: ["discountValue"],
		message: PERCENT_CAP,
	});

// partial edit; maxDiscountAmount nullable so it can be cleared
const promoUpdateSchema = promoFields
	.extend({ maxDiscountAmount: z.number().int().positive().nullable() })
	.partial()
	.strict()
	.refine((p) => Object.keys(p).length > 0, "At least one field is required");

promotionRoutes.post("/", requireRole("manager"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = promoSchema.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createDb(c.env.DB);
	const [inserted] = await db
		.insert(schema.promotions)
		.values({ id: crypto.randomUUID(), ...parsed.data })
		.returning();
	if (inserted) {
		logActivity(c, {
			action: "CREATE",
			entity: "PROMOTION",
			entityId: inserted.id,
			details: { name: inserted.name },
		});
	}
	return created(c, inserted);
});

promotionRoutes.put("/:id", requireRole("manager"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = promoUpdateSchema.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const id = c.req.param("id");
	const db = createDb(c.env.DB);
	const [existing] = await db
		.select()
		.from(schema.promotions)
		.where(
			and(eq(schema.promotions.id, id), isNull(schema.promotions.deletedAt)),
		)
		.limit(1);
	if (!existing) return fail(c, "Promotion not found", 404);

	const type = parsed.data.discountType ?? existing.discountType;
	const value = parsed.data.discountValue ?? existing.discountValue;
	if (type === "percentage" && value > 100)
		return fail(c, "Validation error", 400, {
			formErrors: [],
			fieldErrors: { discountValue: [PERCENT_CAP] },
		});

	const [updated] = await db
		.update(schema.promotions)
		.set({ ...parsed.data, updatedAt: new Date().toISOString() })
		.where(
			and(eq(schema.promotions.id, id), isNull(schema.promotions.deletedAt)),
		)
		.returning();
	if (!updated) return fail(c, "Promotion not found", 404);
	logActivity(c, {
		action: "UPDATE",
		entity: "PROMOTION",
		entityId: updated.id,
		details: { name: updated.name, fields: Object.keys(parsed.data) },
	});
	return ok(c, updated);
});

promotionRoutes.delete("/:id", requireRole("manager"), async (c) => {
	const id = c.req.param("id");
	const db = createDb(c.env.DB);
	const [deleted] = await db
		.update(schema.promotions)
		.set({ deletedAt: new Date().toISOString() })
		.where(
			and(eq(schema.promotions.id, id), isNull(schema.promotions.deletedAt)),
		)
		.returning({ id: schema.promotions.id });
	if (!deleted) return fail(c, "Promotion not found", 404);
	logActivity(c, { action: "DELETE", entity: "PROMOTION", entityId: id });
	return ok(c, null, "Promotion deleted");
});
