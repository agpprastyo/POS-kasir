import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const supplierRoutes = new Hono<AppEnv>();

supplierRoutes.use("*", requireAuth);

const createSupplierBody = z.object({
	name: z.string().trim().min(1).max(120),
	phone: z.string().trim().max(40).optional(),
	email: z.string().trim().email().max(120).optional(),
	address: z.string().trim().max(255).optional(),
	note: z.string().trim().max(255).optional(),
});

supplierRoutes.get("/", requirePermission("product.read"), async (c) => {
	const db = createWorkspaceDb(c);
	const rows = await db
		.select()
		.from(schema.suppliers)
		.orderBy(desc(schema.suppliers.createdAt));
	return ok(c, rows);
});

supplierRoutes.post("/", requirePermission("product.create"), async (c) => {
	const parsed = createSupplierBody.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success) {
		return fail(c, "Invalid supplier payload", 400);
	}
	const data = parsed.data;
	const db = createWorkspaceDb(c);
	const [dup] = await db
		.select({ id: schema.suppliers.id })
		.from(schema.suppliers)
		.where(eq(schema.suppliers.name, data.name))
		.limit(1);
	if (dup) {
		return fail(c, "Supplier name already exists", 409);
	}

	const id = crypto.randomUUID();
	await db.insert(schema.suppliers).values({
		id,
		name: data.name,
		phone: data.phone ?? null,
		email: data.email ?? null,
		address: data.address ?? null,
		note: data.note ?? null,
	});

	logActivity(c, {
		action: "CREATE",
		entity: "PRODUCT",
		entityId: id,
		details: { event: "SUPPLIER_CREATED", name: data.name },
	});

	return created(
		c,
		{
			id,
			name: data.name,
			phone: data.phone ?? null,
			email: data.email ?? null,
			address: data.address ?? null,
			note: data.note ?? null,
		},
		"Supplier created",
	);
});

supplierRoutes.delete(
	"/:id",
	requirePermission("product.delete"),
	async (c) => {
		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
		const [deleted] = await db
			.delete(schema.suppliers)
			.where(eq(schema.suppliers.id, id))
			.returning({ id: schema.suppliers.id });
		if (!deleted) {
			return fail(c, "Supplier not found", 404);
		}
		logActivity(c, {
			action: "DELETE",
			entity: "PRODUCT",
			entityId: id,
			details: { event: "SUPPLIER_DELETED" },
		});
		return ok(c, null, "Supplier deleted");
	},
);
