import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { createDb } from "../db";
import { fail, ok } from "../lib/response";
import type { AppEnv } from "../types";

export const healthRoutes = new Hono<AppEnv>();

healthRoutes.get("/healthz", async (c) => {
	try {
		const db = createDb(c.env.DB);
		await db.run(sql`SELECT 1`);
		await c.env.KV.get("healthz_ping");
		return ok(
			c,
			{ status: "ok", timestamp: new Date().toISOString() },
			"Healthy",
		);
	} catch (err) {
		return fail(c, "Service unhealthy", 503, String(err));
	}
});
