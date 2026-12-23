import { type BackupKind, backupKind, runBackupBody } from "@pos-kasir/shared";
import { Hono } from "hono";
import { logActivity } from "../lib/activity";
import {
	backupDate,
	backupKey,
	listBackups,
	logBackupFailure,
	runBackupNow,
} from "../lib/backup";
import { created, fail, ok } from "../lib/response";
import {
	requireAuth,
	requireInstanceWorkspace,
	requirePermission,
} from "../middleware/auth";
import type { AppEnv } from "../types";

const isRealDate = (d: string) => {
	const t = new Date(`${d}T00:00:00Z`);
	return (
		/^\d{4}-\d{2}-\d{2}$/.test(d) &&
		!Number.isNaN(t.getTime()) &&
		t.toISOString().slice(0, 10) === d
	);
};

export const backupRoutes = new Hono<AppEnv>();

// ponytail: reuses `settings.manage`; split into `backup.manage` (needs roles migration) when backups need their own grant.
backupRoutes.use(
	"*",
	requireAuth,
	requireInstanceWorkspace,
	requirePermission("settings.manage"),
);

backupRoutes.get("/", async (c) => ok(c, await listBackups(c.env.R2)));

backupRoutes.post("/run", async (c) => {
	const parsed = runBackupBody.safeParse(
		(await c.req.json().catch(() => ({}))) ?? {},
	);
	if (!parsed.success) return fail(c, "Invalid backup payload", 400);
	const kind: BackupKind = parsed.data.kind ?? "daily";
	// ponytail: weekly/monthly are cron-only (Sunday / 1st); a manual one would overwrite that period's file with an arbitrary-day snapshot.
	if (kind !== "daily") {
		return fail(c, "Manual backup supports only the daily kind", 400);
	}
	let info: Awaited<ReturnType<typeof runBackupNow>>;
	try {
		info = await runBackupNow(c.env, kind);
	} catch (err) {
		await logBackupFailure(c.env.DB, kind, backupDate(new Date()), err);
		throw err;
	}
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
	if (!kind.success || !isRealDate(date)) {
		return fail(c, "Invalid backup kind or date", 400);
	}
	const key = backupKey(kind.data, date);
	const obj = await c.env.R2.get(key);
	if (!obj) return fail(c, "Backup not found", 404);
	const headers = new Headers();
	headers.set("content-type", "application/octet-stream");
	headers.set(
		"content-disposition",
		`attachment; filename="${kind.data}-${date}.sql.gz.enc"`,
	);
	// ponytail: best-effort audit (logActivity never throws, insert runs in waitUntil); a failed insert does not block the download. Fail closed here if a hard audit guarantee is needed.
	logActivity(c, {
		action: "DOWNLOAD",
		entity: "BACKUP",
		entityId: key,
		details: { key, actor: c.get("user")?.id },
	});
	headers.set("content-length", String(obj.size));
	headers.set("cache-control", "no-store");
	headers.set("x-content-type-options", "nosniff");
	return new Response(obj.body, { headers });
});
