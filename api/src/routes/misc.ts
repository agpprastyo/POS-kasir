import { desc, eq, getTableColumns } from "drizzle-orm";
import { Hono } from "hono";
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

miscRoutes.get(
	"/api/v1/activity-logs",
	requireAuth,
	requireRole("admin"),
	async (c) => {
		const db = createDb(c.env.DB);
		const rows = await db
			.select({
				...getTableColumns(schema.activityLogs),
				userName: schema.user.name,
			})
			.from(schema.activityLogs)
			.leftJoin(schema.user, eq(schema.activityLogs.userId, schema.user.id))
			.orderBy(desc(schema.activityLogs.createdAt))
			.limit(100);
		return ok(c, rows);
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
