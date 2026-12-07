import { eq, isNull } from "drizzle-orm";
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

const promoSchema = z.object({
	name: z.string().min(1),
	description: z.string().optional(),
	discountType: z.enum(["percentage", "fixed"]),
	discountValue: z.number().int().positive(),
	maxDiscountAmount: z.number().int().positive().optional(),
	minOrderAmount: z.number().int().nonnegative().default(0),
	isActive: z.boolean().default(true),
});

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

promotionRoutes.delete("/:id", requireRole("manager"), async (c) => {
	const id = c.req.param("id");
	const db = createDb(c.env.DB);
	await db
		.update(schema.promotions)
		.set({ deletedAt: new Date().toISOString() })
		.where(eq(schema.promotions.id, id));
	logActivity(c, { action: "DELETE", entity: "PROMOTION", entityId: id });
	return ok(c, null, "Promotion deleted");
});
