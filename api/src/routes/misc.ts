import {
	type ActivityLogsResponse,
	activityLogsQuery,
	paymentMethodCreate,
	paymentMethodUpdate,
} from "@lokakas/shared";
import { and, desc, eq, getTableColumns, gte, lte, or, sql } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb, DEFAULT_WORKSPACE_ID } from "../lib/db";
import { fail, ok } from "../lib/response";
import { getAsset } from "../lib/storage";
import {
	hasPermission,
	requireAuth,
	requirePermission,
} from "../middleware/auth";
import type { AppEnv } from "../types";

const activityLogUsersQuery = z.object({
	q: z.string().trim().max(100).default(""),
	limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const miscRoutes = new Hono<AppEnv>();

miscRoutes.get(
	"/api/v1/payment-methods",
	requireAuth,
	requirePermission("pos.use", "settings.manage"),
	async (c) => {
		const includeInactive = c.req.query("includeInactive") === "true";
		if (includeInactive && !hasPermission(c.get("user"), "settings.manage")) {
			return fail(c, "Forbidden: requires settings.manage permission", 403);
		}
		const db = createWorkspaceDb(c);
		const rows = includeInactive
			? await db
					.select()
					.from(schema.paymentMethods)
					.orderBy(schema.paymentMethods.sortOrder, schema.paymentMethods.id)
			: await db
					.select()
					.from(schema.paymentMethods)
					.where(eq(schema.paymentMethods.isActive, true))
					.orderBy(schema.paymentMethods.sortOrder, schema.paymentMethods.id);
		return ok(c, rows);
	},
);

miscRoutes.post(
	"/api/v1/payment-methods",
	requireAuth,
	requirePermission("settings.manage"),
	async (c) => {
		const raw = await c.req.json().catch(() => null);
		const parsed = paymentMethodCreate.safeParse(raw);
		if (!parsed.success) {
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		}
		const db = createWorkspaceDb(c);
		const now = new Date().toISOString();
		const [created] = await db
			.insert(schema.paymentMethods)
			.values({
				name: parsed.data.name,
				type: parsed.data.type,
				isActive: parsed.data.isActive,
				sortOrder: parsed.data.sortOrder,
				config:
					parsed.data.config == null
						? null
						: JSON.stringify(parsed.data.config),
				createdAt: now,
				updatedAt: now,
			})
			.returning();
		if (!created) return fail(c, "Failed to create payment method", 500);
		logActivity(c, {
			action: "CREATE",
			entity: "SETTINGS",
			entityId: String(created.id),
			details: {
				paymentMethodName: created.name,
				type: created.type,
				isActive: created.isActive,
			},
		});
		return ok(c, created, "Payment method created", 201);
	},
);

miscRoutes.put(
	"/api/v1/payment-methods/:id",
	requireAuth,
	requirePermission("settings.manage"),
	async (c) => {
		const id = Number(c.req.param("id"));
		if (!Number.isInteger(id) || id <= 0) {
			return fail(c, "Invalid payment method id", 400);
		}
		const raw = await c.req.json().catch(() => null);
		const parsed = paymentMethodUpdate.safeParse(raw);
		if (!parsed.success) {
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		}
		const db = createWorkspaceDb(c);
		const patch: Partial<typeof schema.paymentMethods.$inferInsert> = {
			updatedAt: new Date().toISOString(),
		};
		if (parsed.data.name !== undefined) patch.name = parsed.data.name;
		if (parsed.data.type !== undefined) patch.type = parsed.data.type;
		if (parsed.data.isActive !== undefined)
			patch.isActive = parsed.data.isActive;
		if (parsed.data.sortOrder !== undefined)
			patch.sortOrder = parsed.data.sortOrder;
		if (parsed.data.config !== undefined) {
			patch.config =
				parsed.data.config === null ? null : JSON.stringify(parsed.data.config);
		}
		const [updated] = await db
			.update(schema.paymentMethods)
			.set(patch)
			.where(eq(schema.paymentMethods.id, id))
			.returning();
		if (!updated) return fail(c, "Payment method not found", 404);
		logActivity(c, {
			action: "UPDATE",
			entity: "SETTINGS",
			entityId: String(updated.id),
			details: {
				paymentMethodName: updated.name,
				type: updated.type,
				isActive: updated.isActive,
			},
		});
		return ok(c, updated, "Payment method updated");
	},
);

miscRoutes.get(
	"/api/v1/activity-logs",
	requireAuth,
	requirePermission("activity_log.view"),
	async (c) => {
		const parsed = activityLogsQuery.safeParse(c.req.query());
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		const { actionType, entityType, userId, search, from, to } = parsed.data;
		// Legacy callers (web, until stage 2) send neither: keep the old "newest 100" answer.
		const legacy =
			parsed.data.page === undefined && parsed.data.limit === undefined;
		const page = parsed.data.page ?? 1;
		const limit = parsed.data.limit ?? (legacy ? 100 : 20);

		const logs = schema.activityLogs;
		// ponytail: LIKE '%x%' scans the table; fine for a small log, add FTS when it grows.
		const like = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : "";
		const where = and(
			actionType ? eq(logs.actionType, actionType) : undefined,
			entityType ? eq(logs.entityType, entityType) : undefined,
			userId ? eq(logs.userId, userId) : undefined,
			search
				? or(
						...[
							logs.entityId,
							logs.actionType,
							logs.entityType,
							logs.details,
							schema.user.name,
						].map((col) => sql`${col} like ${like} escape '\\'`),
					)
				: undefined,
			from ? gte(logs.createdAt, from) : undefined,
			to ? lte(logs.createdAt, to) : undefined,
		);
		const db = createWorkspaceDb(c);
		const [rows, [count]] = await Promise.all([
			db
				.select({ ...getTableColumns(logs), userName: schema.user.name })
				.from(logs)
				.leftJoin(schema.user, eq(logs.userId, schema.user.id))
				.where(where)
				.orderBy(desc(logs.createdAt), desc(logs.id))
				.limit(limit)
				.offset((page - 1) * limit),
			db
				.select({ total: sql<number>`count(*)` })
				.from(logs)
				.leftJoin(schema.user, eq(logs.userId, schema.user.id))
				.where(where),
		]);
		// Same envelope as `ok`, plus paging meta next to `data` (web keeps reading `data` as an array).
		const body: ActivityLogsResponse = {
			success: true,
			message: "Success",
			data: rows,
			total: Number(count?.total ?? 0),
			page,
			limit,
		};
		return c.json(body);
	},
);

const csvCell = (value: unknown): string => {
	const raw = value === null || value === undefined ? "" : String(value);
	const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
	return `"${safe.replaceAll('"', '""')}"`;
};

miscRoutes.get(
	"/api/v1/activity-logs/export",
	requireAuth,
	requirePermission("activity_log.export"),
	async (c) => {
		const parsed = activityLogsQuery.safeParse(c.req.query());
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		const { actionType, entityType, userId, search, from, to } = parsed.data;
		const logs = schema.activityLogs;
		const like = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : "";
		const where = and(
			actionType ? eq(logs.actionType, actionType) : undefined,
			entityType ? eq(logs.entityType, entityType) : undefined,
			userId ? eq(logs.userId, userId) : undefined,
			search
				? or(
						...[
							logs.entityId,
							logs.actionType,
							logs.entityType,
							logs.details,
							schema.user.name,
						].map((col) => sql`${col} like ${like} escape '\\'`),
					)
				: undefined,
			from ? gte(logs.createdAt, from) : undefined,
			to ? lte(logs.createdAt, to) : undefined,
		);
		const db = createWorkspaceDb(c);
		const rows = await db
			.select({ ...getTableColumns(logs), userName: schema.user.name })
			.from(logs)
			.leftJoin(schema.user, eq(logs.userId, schema.user.id))
			.where(where)
			.orderBy(desc(logs.createdAt), desc(logs.id))
			.limit(5000);
		const header = [
			"id",
			"created_at",
			"user_name",
			"action_type",
			"entity_type",
			"entity_id",
			"details",
		].join(",");
		const lines = rows.map((r) =>
			[
				r.id,
				r.createdAt,
				r.userName ?? r.userId ?? "",
				r.actionType,
				r.entityType,
				r.entityId ?? "",
				r.details ?? "",
			]
				.map(csvCell)
				.join(","),
		);
		const csv = [header, ...lines].join("\r\n");
		return new Response(csv, {
			status: 200,
			headers: {
				"content-type": "text/csv; charset=utf-8",
				"content-disposition": 'attachment; filename="activity-logs.csv"',
			},
		});
	},
);

// User picker for the activity-log filter: `activity_log.view` holders may lack `user.read`,
// so this returns only id, name, email (no role, status or other columns).
miscRoutes.get(
	"/api/v1/activity-logs/users",
	requireAuth,
	requirePermission("activity_log.view"),
	async (c) => {
		const parsed = activityLogUsersQuery.safeParse(c.req.query());
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		const { q, limit } = parsed.data;
		const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
		const db = createWorkspaceDb(c);
		const rows = await db
			.select({
				id: schema.user.id,
				name: schema.user.name,
				email: schema.user.email,
			})
			.from(schema.user)
			.where(
				q
					? or(
							sql`${schema.user.name} like ${like} escape '\\'`,
							sql`${schema.user.email} like ${like} escape '\\'`,
						)
					: undefined,
			)
			.orderBy(schema.user.name, schema.user.id)
			.limit(limit);
		return ok(c, rows);
	},
);

// Deny-by-default: the bucket also holds private keys (backups/ is served only by the
// authenticated /backups routes). Every key prefix passed to uploadAsset must be listed here;
// api/test/assets.test.ts fails when one is missing.
export const PUBLIC_ASSET_PREFIXES = ["products/", "branding/"];

const serveAsset = async (c: Context<AppEnv>) => {
	const key = c.req.path.replace(/^(\/api\/v1)?\/assets\//, "");
	// `workspaces/<id>/` is a namespace, not a public prefix: what follows it must be one.
	const ns = /^workspaces\/([\w-]+)\//.exec(key);
	// `default` is never namespaced (its keys keep the pre-workspace form), so no alias for it
	if (ns?.[1] === DEFAULT_WORKSPACE_ID) return fail(c, "Asset not found", 404);
	const rest = ns ? key.slice(ns[0].length) : key;
	if (!PUBLIC_ASSET_PREFIXES.some((p) => rest.startsWith(p)))
		return fail(c, "Asset not found", 404);
	const obj = await getAsset(c.env.R2, key);
	if (!obj) return fail(c, "Asset not found", 404);

	const headers = new Headers();
	obj.writeHttpMetadata(headers);
	headers.set("etag", obj.httpEtag);
	headers.set("cache-control", "public, max-age=31536000");
	headers.set("x-content-type-options", "nosniff");
	headers.set("content-security-policy", "default-src 'none'");

	return new Response(obj.body, { headers });
};

miscRoutes.get("/api/v1/assets/*", serveAsset);
// legacy URLs stored before #306; web worker never forwards these
miscRoutes.get("/assets/*", serveAsset);
