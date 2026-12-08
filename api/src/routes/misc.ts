import { and, desc, eq, getTableColumns, gte, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { fail, ok } from "../lib/response";
import { getAsset } from "../lib/storage";
import { requireAuth, requireRole } from "../middleware/auth";
import type { AppEnv } from "../types";

export const miscRoutes = new Hono<AppEnv>();

miscRoutes.get("/api/v1/payment-methods", requireAuth, async (c) => {
	const db = createDb(c.env.DB);
	const rows = await db
		.select()
		.from(schema.paymentMethods)
		.where(eq(schema.paymentMethods.isActive, true));
	return ok(c, rows);
});

miscRoutes.get("/api/v1/cancellation-reasons", requireAuth, async (c) => {
	const db = createDb(c.env.DB);
	const rows = await db
		.select()
		.from(schema.cancellationReasons)
		.where(eq(schema.cancellationReasons.isActive, true));
	return ok(c, rows);
});

// `createdAt` is stored as 'YYYY-MM-DD HH:MM:SS' (UTC). A bare date means the whole UTC day.
const dbTime = (edge: "from" | "to") =>
	z
		.union([z.iso.date(), z.iso.datetime({ offset: true })])
		.transform((v) =>
			v.length === 10
				? `${v} ${edge === "from" ? "00:00:00" : "23:59:59"}`
				: new Date(v).toISOString().slice(0, 19).replace("T", " "),
		);
const label = z.string().regex(/^[A-Z_]{1,32}$/);
const activityLogsQuery = z
	.object({
		page: z.coerce.number().int().min(1).optional(),
		limit: z.coerce.number().int().min(1).max(100).optional(),
		actionType: label.optional(),
		entityType: label.optional(),
		userId: z.string().min(1).max(64).optional(),
		from: dbTime("from").optional(),
		to: dbTime("to").optional(),
	})
	.refine((q) => !q.from || !q.to || q.from <= q.to, {
		message: "from must not be after to",
		path: ["from"],
	});

miscRoutes.get(
	"/api/v1/activity-logs",
	requireAuth,
	requireRole("admin"),
	async (c) => {
		const parsed = activityLogsQuery.safeParse(c.req.query());
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		const { actionType, entityType, userId, from, to } = parsed.data;
		// Legacy callers (web, until stage 2) send neither: keep the old "newest 100" answer.
		const legacy =
			parsed.data.page === undefined && parsed.data.limit === undefined;
		const page = parsed.data.page ?? 1;
		const limit = parsed.data.limit ?? (legacy ? 100 : 20);

		const logs = schema.activityLogs;
		const where = and(
			actionType ? eq(logs.actionType, actionType) : undefined,
			entityType ? eq(logs.entityType, entityType) : undefined,
			userId ? eq(logs.userId, userId) : undefined,
			from ? gte(logs.createdAt, from) : undefined,
			to ? lte(logs.createdAt, to) : undefined,
		);
		const db = createDb(c.env.DB);
		const [rows, [count]] = await Promise.all([
			db
				.select({ ...getTableColumns(logs), userName: schema.user.name })
				.from(logs)
				.leftJoin(schema.user, eq(logs.userId, schema.user.id))
				.where(where)
				.orderBy(desc(logs.createdAt), desc(logs.id))
				.limit(limit)
				.offset((page - 1) * limit),
			db.select({ total: sql<number>`count(*)` }).from(logs).where(where),
		]);
		// Same envelope as `ok`, plus paging meta next to `data` (web keeps reading `data` as an array).
		return c.json({
			success: true,
			message: "Success",
			data: rows,
			total: Number(count?.total ?? 0),
			page,
			limit,
		});
	},
);

miscRoutes.get("/api/v1/ws", requireAuth, async (c) => {
	if (c.req.header("Upgrade") !== "websocket") {
		return fail(c, "Expected Upgrade: websocket", 426);
	}
	const stub = c.env.ORDER_SYNC_DO.getByName("default-store");
	return stub.fetch(c.req.raw);
});

miscRoutes.get("/assets/*", async (c) => {
	const key = c.req.path.replace(/^\/assets\//, "");
	const obj = await getAsset(c.env.R2, key);
	if (!obj) return fail(c, "Asset not found", 404);

	const headers = new Headers();
	obj.writeHttpMetadata(headers);
	headers.set("etag", obj.httpEtag);
	headers.set("cache-control", "public, max-age=31536000");
	headers.set("x-content-type-options", "nosniff");
	headers.set("content-security-policy", "default-src 'none'");

	return new Response(obj.body, { headers });
});
