import { type BackupKind, backupKind, runBackupBody } from "@pos-kasir/shared";
import { Hono } from "hono";
import { logActivity } from "../lib/activity";
import { backupKey, listBackups, runBackupNow } from "../lib/backup";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const backupRoutes = new Hono<AppEnv>();

// ponytail: reuses `settings.manage`; split into `backup.manage` (needs roles migration) when backups need their own grant.
backupRoutes.use("*", requireAuth, requirePermission("settings.manage"));

backupRoutes.get("/", async (c) => ok(c, await listBackups(c.env.R2)));

backupRoutes.post("/run", async (c) => {
	const parsed = runBackupBody.safeParse(
		(await c.req.json().catch(() => ({}))) ?? {},
	);
	if (!parsed.success) return fail(c, "Invalid backup payload", 400);
	const kind: BackupKind = parsed.data.kind ?? "daily";
	const info = await runBackupNow(c.env.DB, c.env.R2, kind);
	logActivity(c, {
		action: "CREATE",
		entity: "BACKUP",
		entityId: info.key,
		details: { kind: info.kind, date: info.date, size: info.size },
	});
	return created(c, info, "Backup created");
});

backupRoutes.get("/:kind/:date/download", async (c) => {
	const kind = backupKind.safeParse(c.req.param("kind"));
	const date = c.req.param("date");
	if (
		!kind.success ||
		!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
		new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date
	) {
		return fail(c, "Invalid backup kind or date", 400);
	}
	const key = backupKey(kind.data, date);
	const obj = await c.env.R2.get(key);
	if (!obj) return fail(c, "Backup not found", 404);
	const headers = new Headers();
	headers.set("content-type", "application/gzip");
	headers.set(
		"content-disposition",
		`attachment; filename="${kind.data}-${date}.sql.gz"`,
	);
	headers.set("content-length", String(obj.size));
	return new Response(obj.body, { headers });
});
