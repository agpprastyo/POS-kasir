import {
	type Customer,
	customerCreate,
	customersQuery,
	customerUpdate,
} from "@pos-kasir/shared";
import { asc, desc, eq, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

// Drizzle wraps D1 errors and puts bound params in `message`; match the driver error in `cause` only.
const isPhoneConflict = (e: unknown) => {
	const src = e instanceof Error && e.cause ? e.cause : e;
	return /UNIQUE constraint failed: customers\.workspace_id, customers\.phone/.test(
		src instanceof Error ? src.message : String(src),
	);
};

const isFkConflict = (e: unknown) => {
	const src = e instanceof Error && e.cause ? e.cause : e;
	return /FOREIGN KEY constraint failed/.test(
		src instanceof Error ? src.message : String(src),
	);
};

export const customerRoutes = new Hono<AppEnv>();

customerRoutes.use("*", requireAuth);

customerRoutes.get(
	"/",
	requirePermission("data.read", "customer.read"),
	async (c) => {
		const parsed = customersQuery.safeParse(c.req.query());
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		const { q, limit } = parsed.data;
		const db = createWorkspaceDb(c);
		// Neither q nor limit: legacy answer (every customer).
		if (q === undefined && limit === undefined) {
			const rows: Customer[] = await db
				.select()
				.from(schema.customers)
				.orderBy(schema.customers.id);
			return ok(c, rows);
		}
		// ponytail: LIKE '%x%' scans the table; fine for thousands of rows, add FTS when it grows.
		const search = q && q.length >= 2;
		const like = search ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : "";
		const rows: Customer[] = await db
			.select()
			.from(schema.customers)
			.where(
				search
					? or(
							...[schema.customers.name, schema.customers.phone].map(
								(col) => sql`${col} like ${like} escape '\\'`,
							),
						)
					: undefined,
			)
			.orderBy(
				...(search
					? [asc(schema.customers.name), asc(schema.customers.id)]
					: [desc(schema.customers.createdAt), desc(schema.customers.id)]),
			)
			.limit(limit ?? 50);
		return ok(c, rows);
	},
);

customerRoutes.post("/", requirePermission("customer.create"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = customerCreate.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createWorkspaceDb(c);
	let inserted: Customer | undefined;
	try {
		[inserted] = await db
			.insert(schema.customers)
			.values({ id: crypto.randomUUID(), ...parsed.data })
			.returning();
	} catch (e) {
		if (isPhoneConflict(e)) return fail(c, "Phone already registered", 409);
		throw e;
	}
	if (inserted) {
		logActivity(c, {
			action: "CREATE",
			entity: "CUSTOMER",
			entityId: inserted.id,
			details: { name: inserted.name },
		});
	}
	return created(c, inserted);
});

customerRoutes.get(
	"/:id",
	requirePermission("data.read", "customer.read"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const [customer]: Customer[] = await db
			.select()
			.from(schema.customers)
			.where(eq(schema.customers.id, c.req.param("id")))
			.limit(1);
		if (!customer) return fail(c, "Customer not found", 404);
		return ok(c, customer);
	},
);

customerRoutes.put("/:id", requirePermission("customer.update"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = customerUpdate.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createWorkspaceDb(c);
	let updated: Customer | undefined;
	try {
		[updated] = await db
			.update(schema.customers)
			.set({ ...parsed.data, updatedAt: new Date().toISOString() })
			.where(eq(schema.customers.id, c.req.param("id")))
			.returning();
	} catch (e) {
		if (isPhoneConflict(e)) return fail(c, "Phone already registered", 409);
		throw e;
	}
	if (!updated) return fail(c, "Customer not found", 404);
	logActivity(c, {
		action: "UPDATE",
		entity: "CUSTOMER",
		entityId: updated.id,
		details: { name: updated.name, fields: Object.keys(parsed.data) },
	});
	return ok(c, updated);
});

// Hard delete: customers have no soft delete, so a customer with orders is refused (the FK is the guard, race-free).
customerRoutes.delete(
	"/:id",
	requirePermission("customer.delete"),
	async (c) => {
		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
		let deleted: { id: string } | undefined;
		try {
			[deleted] = await db
				.delete(schema.customers)
				.where(eq(schema.customers.id, id))
				.returning({ id: schema.customers.id });
		} catch (e) {
			if (isFkConflict(e))
				return fail(c, "Customer has orders and cannot be deleted", 409);
			throw e;
		}
		if (!deleted) return fail(c, "Customer not found", 404);
		logActivity(c, { action: "DELETE", entity: "CUSTOMER", entityId: id });
		return ok(c, null, "Customer deleted");
	},
);
