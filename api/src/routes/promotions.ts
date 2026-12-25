import {
	PROMOTION_PERCENT_CAP,
	type Promotion,
	promotionCreate,
	promotionUpdate,
} from "@pos-kasir/shared";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const promotionRoutes = new Hono<AppEnv>();

promotionRoutes.use("*", requireAuth);

promotionRoutes.get(
	"/",
	requirePermission("data.read", "promotion.read"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const rows: Promotion[] = await db
			.select()
			.from(schema.promotions)
			.where(isNull(schema.promotions.deletedAt));
		return ok(c, rows);
	},
);

promotionRoutes.post("/", requirePermission("promotion.create"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = promotionCreate.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createWorkspaceDb(c);
	const [inserted]: Promotion[] = await db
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

promotionRoutes.put(
	"/:id",
	requirePermission("promotion.update"),
	async (c) => {
		const body = await c.req.json().catch(() => null);
		const parsed = promotionUpdate.safeParse(body);
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));

		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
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
				fieldErrors: { discountValue: [PROMOTION_PERCENT_CAP] },
			});

		const [updated]: Promotion[] = await db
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
	},
);

promotionRoutes.delete(
	"/:id",
	requirePermission("promotion.delete"),
	async (c) => {
		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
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
	},
);
