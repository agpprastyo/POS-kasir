import { and, count, eq, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb, type WorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import {
	hasPermission,
	requireAuth,
	requirePermission,
} from "../middleware/auth";
import type { AppEnv } from "../types";

export const cancellationReasonRoutes = new Hono<AppEnv>();

cancellationReasonRoutes.use("*", requireAuth);

const reasonSchema = z.object({
	reason: z.string().trim().min(1).max(100),
	// ponytail: omitted stays undefined (PUT keeps old value); "" or null clears to NULL.
	description: z
		.string()
		.trim()
		.max(200)
		.nullish()
		.transform((v) => (v === undefined ? undefined : v || null)),
	isActive: z.boolean().optional(),
});

const reasons = schema.cancellationReasons;

// Cancel dialog reads this: active only. settings.manage may pass `?all=1` to also see inactive ones.
cancellationReasonRoutes.get(
	"/",
	requirePermission("pos.use", "settings.manage"),
	async (c) => {
		const all = c.req.query("all") === "1";
		if (all && !hasPermission(c.get("user"), "settings.manage"))
			return fail(c, "Forbidden: requires settings.manage permission", 403);
		const db = createWorkspaceDb(c);
		const rows = await db
			.select()
			.from(reasons)
			.where(all ? undefined : eq(reasons.isActive, true))
			.orderBy(reasons.id);
		return ok(c, rows);
	},
);

const duplicate = async (db: WorkspaceDb, name: string, exceptId?: number) => {
	const [row] = await db
		.select({ id: reasons.id })
		.from(reasons)
		.where(
			and(
				sql`lower(${reasons.reason}) = lower(${name})`,
				exceptId === undefined ? undefined : ne(reasons.id, exceptId),
			),
		)
		.limit(1);
	return !!row;
};

cancellationReasonRoutes.post(
	"/",
	requirePermission("settings.manage"),
	async (c) => {
		const parsed = reasonSchema.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		if (await duplicate(createWorkspaceDb(c), parsed.data.reason))
			return fail(c, "Cancellation reason already exists", 409);

		const [inserted] = await createWorkspaceDb(c)
			.insert(reasons)
			.values({
				reason: parsed.data.reason,
				description: parsed.data.description ?? null,
				isActive: parsed.data.isActive ?? true,
			})
			.returning();
		if (inserted) {
			logActivity(c, {
				action: "CREATE",
				entity: "CANCELLATION_REASON",
				entityId: inserted.id,
				details: { reason: inserted.reason },
			});
		}
		return created(c, inserted);
	},
);

cancellationReasonRoutes.put(
	"/:id",
	requirePermission("settings.manage"),
	async (c) => {
		const id = Number(c.req.param("id"));
		const parsed = reasonSchema.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		if (await duplicate(createWorkspaceDb(c), parsed.data.reason, id))
			return fail(c, "Cancellation reason already exists", 409);

		const [updated] = await createWorkspaceDb(c)
			.update(reasons)
			.set({
				reason: parsed.data.reason,
				description: parsed.data.description,
				isActive: parsed.data.isActive,
				updatedAt: new Date().toISOString(),
			})
			.where(eq(reasons.id, id))
			.returning();
		if (!updated) return fail(c, "Cancellation reason not found", 404);
		logActivity(c, {
			action: "UPDATE",
			entity: "CANCELLATION_REASON",
			entityId: id,
			details: { reason: updated.reason, isActive: updated.isActive },
		});
		return ok(c, updated);
	},
);

// Used by an order: deactivate so order history keeps its reason. Unused: remove the row.
cancellationReasonRoutes.delete(
	"/:id",
	requirePermission("settings.manage"),
	async (c) => {
		const id = Number(c.req.param("id"));
		const db = createWorkspaceDb(c);
		const [existing] = await db
			.select()
			.from(reasons)
			.where(eq(reasons.id, id))
			.limit(1);
		if (!existing) return fail(c, "Cancellation reason not found", 404);

		const [used] = await db
			.select({ total: count() })
			.from(schema.orders)
			.where(eq(schema.orders.cancellationReasonId, id));
		const mode = (used?.total ?? 0) > 0 ? "soft" : "hard";
		if (mode === "soft") {
			await db
				.update(reasons)
				.set({ isActive: false, updatedAt: new Date().toISOString() })
				.where(eq(reasons.id, id));
		} else {
			await db.delete(reasons).where(eq(reasons.id, id));
		}
		logActivity(c, {
			action: "DELETE",
			entity: "CANCELLATION_REASON",
			entityId: id,
			details: { reason: existing.reason, mode },
		});
		return ok(c, { id, mode }, "Cancellation reason deleted");
	},
);
