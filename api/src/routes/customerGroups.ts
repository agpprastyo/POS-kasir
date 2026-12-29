import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const customerGroupRoutes = new Hono<AppEnv>();

customerGroupRoutes.use("*", requireAuth);

const createGroupBody = z.object({
	name: z.string().trim().min(1).max(80),
	description: z.string().trim().max(255).optional(),
	discountType: z.enum(["percentage", "fixed"]).default("percentage"),
	discountValue: z.number().int().min(0),
});

customerGroupRoutes.get("/", requirePermission("customer.read"), async (c) => {
	const db = createWorkspaceDb(c);
	const rows = await db
		.select()
		.from(schema.customerGroups)
		.orderBy(desc(schema.customerGroups.createdAt));
	return ok(c, rows);
});

customerGroupRoutes.post(
	"/",
	requirePermission("customer.create"),
	async (c) => {
		const parsed = createGroupBody.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success) {
			return fail(c, "Invalid customer group payload", 400);
		}
		const data = parsed.data;
		if (data.discountType === "percentage" && data.discountValue > 100) {
			return fail(c, "Percentage discount cannot exceed 100", 400);
		}
		const db = createWorkspaceDb(c);
		const [dup] = await db
			.select({ id: schema.customerGroups.id })
			.from(schema.customerGroups)
			.where(eq(schema.customerGroups.name, data.name))
			.limit(1);
		if (dup) {
			return fail(c, "Customer group name already exists", 409);
		}

		const id = crypto.randomUUID();
		await db.insert(schema.customerGroups).values({
			id,
			name: data.name,
			description: data.description ?? null,
			discountType: data.discountType,
			discountValue: data.discountValue,
		});

		logActivity(c, {
			action: "CREATE",
			entity: "CUSTOMER",
			entityId: id,
			details: {
				event: "CUSTOMER_GROUP_CREATED",
				name: data.name,
				discountType: data.discountType,
				discountValue: data.discountValue,
			},
		});

		return created(
			c,
			{
				id,
				...data,
				description: data.description ?? null,
			},
			"Customer group created",
		);
	},
);

customerGroupRoutes.delete(
	"/:id",
	requirePermission("customer.delete"),
	async (c) => {
		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
		const [deleted] = await db
			.delete(schema.customerGroups)
			.where(eq(schema.customerGroups.id, id))
			.returning({ id: schema.customerGroups.id });
		if (!deleted) {
			return fail(c, "Customer group not found", 404);
		}
		logActivity(c, {
			action: "DELETE",
			entity: "CUSTOMER",
			entityId: id,
			details: { event: "CUSTOMER_GROUP_DELETED" },
		});
		return ok(c, null, "Customer group deleted");
	},
);
