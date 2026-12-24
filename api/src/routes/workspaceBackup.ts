import {
	WORKSPACE_BACKUP_FORMAT,
	WORKSPACE_BACKUP_SETTING_KEYS,
	WORKSPACE_BACKUP_VERSION,
	WORKSPACE_RESTORE_MAX_BYTES,
	WORKSPACE_RESTORE_MAX_ROWS,
	type WorkspaceBackupData,
	type WorkspaceBackupFile,
	type WorkspaceRestoreResult,
	workspaceBackupFile,
} from "@pos-kasir/shared";
import { inArray, sql } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { deleteCached } from "../lib/cache";
import { createWorkspaceDb } from "../lib/db";
import { requireFeature } from "../lib/features";
import { fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import { requireIdempotency } from "../middleware/idempotency";
import type { AppEnv } from "../types";

/**
 * Per-workspace export and restore (#541). Unlike `/backups` (whole database, `default` only) this only
 * ever reads and writes the active workspace: every statement goes through `createWorkspaceDb`.
 */
export const workspaceBackupRoutes = new Hono<AppEnv>();

workspaceBackupRoutes.use(
	"*",
	requireAuth,
	requirePermission("settings.manage"),
);

const strip = <T extends { workspaceId: string }>({
	workspaceId: _w,
	...rest
}: T) => rest;
const nameOf = <K extends string>(
	rows: ({ id: number } & Record<K, string>)[],
	col: K,
) => new Map(rows.map((r) => [r.id, r[col]]));

workspaceBackupRoutes.get("/export", async (c) => {
	const db = createWorkspaceDb(c);
	const t = schema;
	const [
		categories,
		paymentMethods,
		cancellationReasons,
		promotions,
		customers,
		products,
		productOptions,
		stockHistory,
		shifts,
		cashTransactions,
		orders,
		orderItems,
		orderItemOptions,
		settings,
	] = await Promise.all([
		db.select().from(t.categories),
		db.select().from(t.paymentMethods),
		db.select().from(t.cancellationReasons),
		db.select().from(t.promotions),
		db.select().from(t.customers),
		db.select().from(t.products),
		db.select().from(t.productOptions),
		db.select().from(t.stockHistory),
		db.select().from(t.shifts),
		db.select().from(t.cashTransactions),
		db.select().from(t.orders),
		db.select().from(t.orderItems),
		db.select().from(t.orderItemOptions),
		db
			.select()
			.from(t.settings)
			.where(inArray(t.settings.key, [...WORKSPACE_BACKUP_SETTING_KEYS])),
	]);
	const cat = nameOf(categories, "name");
	const pay = nameOf(paymentMethods, "name");
	const why = nameOf(cancellationReasons, "reason");

	const data: WorkspaceBackupData = {
		categories: categories.map(({ id: _i, ...r }) => strip(r)),
		paymentMethods: paymentMethods.map(({ id: _i, ...r }) => strip(r)),
		cancellationReasons: cancellationReasons.map(({ id: _i, ...r }) =>
			strip(r),
		),
		promotions: promotions.map(strip),
		customers: customers.map(strip),
		products: products.map(({ categoryId, ...r }) => ({
			...strip(r),
			categoryName: categoryId == null ? null : (cat.get(categoryId) ?? null),
		})),
		productOptions: productOptions.map(strip),
		stockHistory: stockHistory.map(strip),
		shifts: shifts.map(strip),
		cashTransactions: cashTransactions.map(strip),
		orders: orders.map(({ paymentMethodId, cancellationReasonId, ...r }) => ({
			...strip(r),
			paymentMethodName:
				paymentMethodId == null ? null : (pay.get(paymentMethodId) ?? null),
			cancellationReason:
				cancellationReasonId == null
					? null
					: (why.get(cancellationReasonId) ?? null),
		})),
		orderItems: orderItems.map(strip),
		orderItemOptions: orderItemOptions.map(strip),
		settings: settings.map(({ key, value, updatedAt }) => ({
			key: key as "branding" | "printer",
			value,
			updatedAt,
		})),
	};
	if (
		Object.values(data).reduce((n, r) => n + r.length, 0) >
		WORKSPACE_RESTORE_MAX_ROWS
	) {
		return fail(c, "Workspace is too large to export as one file", 413);
	}
	const file: WorkspaceBackupFile = {
		format: WORKSPACE_BACKUP_FORMAT,
		version: WORKSPACE_BACKUP_VERSION,
		exportedAt: new Date().toISOString(),
		data,
	};
	logActivity(c, {
		action: "DOWNLOAD",
		entity: "BACKUP",
		entityId: `workspace:${db.workspaceId}`,
		details: { scope: "workspace", actor: c.get("user").id },
	});
	const body = JSON.stringify(file);
	// An export that restore would refuse (413) is a silent data loss: never hand it out.
	if (new TextEncoder().encode(body).length > WORKSPACE_RESTORE_MAX_BYTES) {
		return fail(
			c,
			"Workspace export exceeds the restore size limit (4 MiB), so it could not be restored; nothing was exported",
			413,
			{ code: "EXPORT_TOO_LARGE" },
		);
	}
	return new Response(body, {
		headers: {
			"content-type": "application/json",
			"content-disposition": `attachment; filename="workspace-${db.workspaceId}-${file.exportedAt.slice(0, 10)}.json"`,
			"cache-control": "no-store",
			"x-content-type-options": "nosniff",
		},
	});
});

/** Every foreign key inside the file must point at a row of the same file. */
function brokenReference(d: WorkspaceBackupData): string | null {
	const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
	const checks: [string, (string | null | undefined)[], Set<string>][] = [
		[
			"productOptions.productId",
			d.productOptions.map((r) => r.productId),
			ids(d.products),
		],
		[
			"stockHistory.productId",
			d.stockHistory.map((r) => r.productId),
			ids(d.products),
		],
		[
			"cashTransactions.shiftId",
			d.cashTransactions.map((r) => r.shiftId),
			ids(d.shifts),
		],
		["orders.shiftId", d.orders.map((r) => r.shiftId), ids(d.shifts)],
		["orders.customerId", d.orders.map((r) => r.customerId), ids(d.customers)],
		[
			"orders.appliedPromotionId",
			d.orders.map((r) => r.appliedPromotionId),
			ids(d.promotions),
		],
		["orderItems.orderId", d.orderItems.map((r) => r.orderId), ids(d.orders)],
		[
			"orderItems.productId",
			d.orderItems.map((r) => r.productId),
			ids(d.products),
		],
		[
			"orderItemOptions.orderItemId",
			d.orderItemOptions.map((r) => r.orderItemId),
			ids(d.orderItems),
		],
		[
			"orderItemOptions.productOptionId",
			d.orderItemOptions.map((r) => r.productOptionId),
			ids(d.productOptions),
		],
	];
	for (const [name, values, known] of checks)
		if (values.some((v) => v != null && !known.has(v))) return name;
	const names = (rows: { name: string }[]) => new Set(rows.map((r) => r.name));
	const nameChecks: [string, (string | null | undefined)[], Set<string>][] = [
		[
			"products.categoryName",
			d.products.map((r) => r.categoryName),
			names(d.categories),
		],
		[
			"orders.paymentMethodName",
			d.orders.map((r) => r.paymentMethodName),
			names(d.paymentMethods),
		],
		[
			"orders.cancellationReason",
			d.orders.map((r) => r.cancellationReason),
			new Set(d.cancellationReasons.map((r) => r.reason)),
		],
	];
	for (const [name, values, known] of nameChecks)
		if (values.some((v) => v != null && !known.has(v))) return name;
	return null;
}

const nn = <T extends object>(row: T) =>
	Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v ?? null])) as T;

// Replace mode, one atomic batch: the active workspace's rows are deleted and re-inserted. A row id
// that already belongs to another workspace hits the primary key and aborts the whole batch.
// backup.restore: denied before the idempotency key, body read or any DB write; export stays open.
workspaceBackupRoutes.use("/restore", requireFeature("backup.restore"));
workspaceBackupRoutes.post("/restore", requireIdempotency, async (c) => {
	const declared = Number(c.req.header("content-length") ?? 0);
	if (declared > WORKSPACE_RESTORE_MAX_BYTES) {
		return fail(c, "Restore file is too large", 413);
	}
	const raw = await c.req.text();
	if (new TextEncoder().encode(raw).length > WORKSPACE_RESTORE_MAX_BYTES) {
		return fail(c, "Restore file is too large", 413);
	}
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		return fail(c, "Invalid restore file", 400);
	}
	const parsed = workspaceBackupFile.safeParse(json);
	if (!parsed.success) {
		return fail(c, "Invalid restore file", 400, {
			issues: parsed.error.issues
				.slice(0, 10)
				.map((i) => `${i.path.join(".")}: ${i.message}`),
		});
	}
	const d = parsed.data.data;
	const total = Object.values(d).reduce((n, r) => n + r.length, 0);
	if (total > WORKSPACE_RESTORE_MAX_ROWS) {
		return fail(c, "Restore file has too many rows", 413);
	}
	const broken = brokenReference(d);
	if (broken) return fail(c, `Invalid reference: ${broken}`, 400);
	const db = createWorkspaceDb(c);
	const ws = db.workspaceId;
	const me = c.get("user").id;

	// Accounts are not part of the file: a user id that is not a member here becomes NULL (or the restorer when required).
	const members = new Set(
		(
			await c.env.DB.prepare(
				"SELECT user_id FROM workspace_members WHERE workspace_id = ?",
			)
				.bind(ws)
				.all<{ user_id: string }>()
		).results.map((r) => r.user_id),
	);
	const keep = (u: string | null | undefined) =>
		u && members.has(u) ? u : null;
	// One open shift per user (unique index): refuse files that would collide after the user remap instead of reporting a misleading 409.
	const openOwners = d.shifts
		.filter((r) => r.status === "open")
		.map((r) => keep(r.userId) ?? me);
	if (new Set(openOwners).size !== openOwners.length) {
		return fail(
			c,
			"Invalid file: more than one open shift would belong to the same user (users that are not members of this workspace are mapped to the restorer); close the shifts and export again",
			400,
			{ code: "SHIFT_OPEN_CONFLICT" },
		);
	}
	const t = schema;
	const lookup = (
		table: "categories" | "payment_methods" | "cancellation_reasons",
		col: "name" | "reason",
		value: string | null | undefined,
	) =>
		value == null
			? null
			: sql`(SELECT id FROM ${sql.raw(table)} WHERE workspace_id = ${ws} AND ${sql.raw(col)} = ${value})`;

	// D1 allows 100 bound parameters per statement; sub-selects add two per row.
	const insert = (table: SQLiteTable, rows: object[]) => {
		const first = rows[0];
		if (!first) return [];
		const size = Math.max(1, Math.floor(90 / (Object.keys(first).length + 3)));
		const out = [];
		for (let i = 0; i < rows.length; i += size)
			out.push(
				db
					.insert(table as typeof t.products)
					.values(rows.slice(i, i + size) as never),
			);
		return out;
	};
	const settingKeys = [...WORKSPACE_BACKUP_SETTING_KEYS];
	const statements = [
		db.delete(t.orderItemOptions),
		db.delete(t.orderItems),
		db.delete(t.orders),
		db.delete(t.cashTransactions),
		db.delete(t.shifts),
		db.delete(t.stockHistory),
		db.delete(t.productOptions),
		db.delete(t.products),
		db.delete(t.promotions),
		db.delete(t.customers),
		db.delete(t.settings).where(inArray(t.settings.key, settingKeys)),
		...d.categories.map((r) =>
			db
				.insert(t.categories)
				.values(nn(r))
				.onConflictDoUpdate({
					target: [t.categories.workspaceId, t.categories.name],
					set: { description: r.description ?? null, updatedAt: r.updatedAt },
				}),
		),
		...d.paymentMethods.map((r) =>
			db
				.insert(t.paymentMethods)
				.values(nn(r))
				.onConflictDoUpdate({
					target: [t.paymentMethods.workspaceId, t.paymentMethods.name],
					set: { isActive: r.isActive, updatedAt: r.updatedAt },
				}),
		),
		...d.cancellationReasons.map((r) =>
			db
				.insert(t.cancellationReasons)
				.values(nn(r))
				.onConflictDoUpdate({
					target: [
						t.cancellationReasons.workspaceId,
						t.cancellationReasons.reason,
					],
					set: {
						description: r.description ?? null,
						isActive: r.isActive,
						updatedAt: r.updatedAt,
					},
				}),
		),
		...insert(t.promotions, d.promotions.map(nn)),
		...insert(t.customers, d.customers.map(nn)),
		...insert(
			t.products,
			d.products.map(({ categoryName, ...r }) => ({
				...nn(r),
				categoryId: lookup("categories", "name", categoryName),
			})),
		),
		...insert(t.productOptions, d.productOptions.map(nn)),
		...insert(
			t.stockHistory,
			d.stockHistory.map((r) => ({ ...nn(r), userId: keep(r.userId) })),
		),
		...insert(
			t.shifts,
			d.shifts.map((r) => ({ ...nn(r), userId: keep(r.userId) ?? me })),
		),
		...insert(
			t.cashTransactions,
			d.cashTransactions.map((r) => ({
				...nn(r),
				userId: keep(r.userId) ?? me,
			})),
		),
		...insert(
			t.orders,
			d.orders.map(({ paymentMethodName, cancellationReason, ...r }) => ({
				...nn(r),
				userId: keep(r.userId),
				paymentMethodId: lookup("payment_methods", "name", paymentMethodName),
				cancellationReasonId: lookup(
					"cancellation_reasons",
					"reason",
					cancellationReason,
				),
			})),
		),
		...insert(t.orderItems, d.orderItems.map(nn)),
		...insert(t.orderItemOptions, d.orderItemOptions.map(nn)),
		...insert(t.settings, d.settings.map(nn)),
	];
	try {
		await db.batch(statements as never);
	} catch (err) {
		const msg = String((err as Error)?.message ?? err);
		const cause = String((err as { cause?: unknown })?.cause ?? "");
		if (/UNIQUE constraint failed/i.test(msg + cause)) {
			return fail(
				c,
				"Restore conflicts: an id or unique value (order number, barcode, SKU, phone, name) is already used, in another workspace or twice in the file; nothing was changed",
				409,
			);
		}
		throw err;
	}
	await Promise.all(
		settingKeys.map((k) => deleteCached(c.env.KV, `settings:${ws}:${k}`)),
	);
	const result: WorkspaceRestoreResult = {
		categories: d.categories.length,
		paymentMethods: d.paymentMethods.length,
		cancellationReasons: d.cancellationReasons.length,
		promotions: d.promotions.length,
		customers: d.customers.length,
		products: d.products.length,
		productOptions: d.productOptions.length,
		stockHistory: d.stockHistory.length,
		shifts: d.shifts.length,
		cashTransactions: d.cashTransactions.length,
		orders: d.orders.length,
		orderItems: d.orderItems.length,
		orderItemOptions: d.orderItemOptions.length,
		settings: d.settings.length,
	};
	logActivity(c, {
		action: "UPDATE",
		entity: "BACKUP",
		entityId: `workspace:${ws}`,
		details: { scope: "workspace", op: "restore", rows: total },
	});
	return ok(c, result, "Workspace restored");
});
