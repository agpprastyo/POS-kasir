import {
	type BackupSettings,
	type BrandingSettings,
	backupSettings,
	brandingSettings,
	DEFAULT_BACKUP_SETTINGS,
	type LogoUpload,
	type PrinterSettings,
	printerSettings,
} from "@pos-kasir/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { getCachedJson, setCachedJson } from "../lib/cache";
import { createWorkspaceDb, type WorkspaceDb } from "../lib/db";
import { fail, ok } from "../lib/response";
import { uploadAsset, validateImageUpload } from "../lib/storage";
import {
	requireAuth,
	requireInstanceWorkspace,
	requirePermission,
} from "../middleware/auth";
import type { AppEnv } from "../types";

export const settingRoutes = new Hono<AppEnv>();

settingRoutes.use("*", requireAuth);

async function readSetting(db: WorkspaceDb, key: string) {
	const [row] = await db
		.select()
		.from(schema.settings)
		.where(eq(schema.settings.key, key))
		.limit(1);
	try {
		return row ? (JSON.parse(row.value) as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

/** Keys whose value differs (added, removed or edited). Names only, never values. */
function changedKeys(
	before: Record<string, unknown>,
	after: Record<string, unknown>,
) {
	return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
		(k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
	);
}

settingRoutes.get(
	"/branding",
	requirePermission("pos.use", "data.read", "settings.manage"),
	async (c) => {
		const cached = await getCachedJson<BrandingSettings>(
			c.env.KV,
			`settings:${c.get("workspaceId")}:branding`,
		);
		if (cached) return ok(c, cached);

		const db = createWorkspaceDb(c);
		const [row] = await db
			.select()
			.from(schema.settings)
			.where(eq(schema.settings.key, "branding"))
			.limit(1);

		const value: BrandingSettings = row
			? JSON.parse(row.value)
			: { storeName: c.env.APP_NAME ?? "LokaKas" };
		c.executionCtx.waitUntil(
			setCachedJson(
				c.env.KV,
				`settings:${c.get("workspaceId")}:branding`,
				value,
				300,
			),
		);
		return ok(c, value);
	},
);

settingRoutes.put(
	"/branding",
	requirePermission("settings.manage"),
	async (c) => {
		const parsed = brandingSettings.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success) return fail(c, "Invalid branding payload", 400);
		const body = parsed.data;

		const db = createWorkspaceDb(c);
		const fields = changedKeys(await readSetting(db, "branding"), body);
		const serialized = JSON.stringify(body);
		await db
			.insert(schema.settings)
			.values({ key: "branding", value: serialized })
			.onConflictDoUpdate({
				target: [schema.settings.workspaceId, schema.settings.key],
				set: { value: serialized, updatedAt: new Date().toISOString() },
			});

		c.executionCtx.waitUntil(
			setCachedJson(
				c.env.KV,
				`settings:${c.get("workspaceId")}:branding`,
				body,
				300,
			),
		);
		if (fields.length)
			logActivity(c, {
				action: "UPDATE",
				entity: "SETTINGS",
				entityId: "branding",
				details: {
					fields,
					...(fields.includes("app_logo") && {
						logo: body.app_logo ? "set" : "removed",
					}),
				},
			});
		return ok(c, body, "Branding updated");
	},
);

settingRoutes.post(
	"/branding/logo",
	requirePermission("settings.manage"),
	async (c) => {
		const formData = await c.req.formData().catch(() => null);
		const file = formData?.get("logo");
		if (!(file instanceof File)) return fail(c, "logo file is required", 400);
		const validationError = validateImageUpload(file);
		if (validationError) return fail(c, validationError, 400);

		const key = `branding/logo-${crypto.randomUUID()}`;
		const { url: logoUrl } = await uploadAsset(
			c.env.R2,
			c.get("workspaceId"),
			key,
			await file.arrayBuffer(),
			file.type,
		);
		logActivity(c, {
			action: "UPDATE",
			entity: "SETTINGS",
			entityId: "logo",
			details: { logo: "uploaded" },
		});
		const uploaded: LogoUpload = { logoUrl };
		return ok(c, uploaded, "Logo uploaded");
	},
);

settingRoutes.get(
	"/printer",
	requirePermission("pos.use", "settings.manage"),
	async (c) => {
		const cached = await getCachedJson<PrinterSettings>(
			c.env.KV,
			`settings:${c.get("workspaceId")}:printer`,
		);
		if (cached) return ok(c, cached);

		const db = createWorkspaceDb(c);
		const [row] = await db
			.select()
			.from(schema.settings)
			.where(eq(schema.settings.key, "printer"))
			.limit(1);

		const value: PrinterSettings = row
			? JSON.parse(row.value)
			: { mode: "web_bluetooth", paperWidth: 58 };
		c.executionCtx.waitUntil(
			setCachedJson(
				c.env.KV,
				`settings:${c.get("workspaceId")}:printer`,
				value,
				300,
			),
		);
		return ok(c, value);
	},
);

settingRoutes.put(
	"/printer",
	requirePermission("settings.manage"),
	async (c) => {
		const parsed = printerSettings.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success) return fail(c, "Invalid printer settings", 400);
		const body = parsed.data;

		const db = createWorkspaceDb(c);
		const fields = changedKeys(await readSetting(db, "printer"), body);
		const serialized = JSON.stringify(body);
		await db
			.insert(schema.settings)
			.values({ key: "printer", value: serialized })
			.onConflictDoUpdate({
				target: [schema.settings.workspaceId, schema.settings.key],
				set: { value: serialized, updatedAt: new Date().toISOString() },
			});

		c.executionCtx.waitUntil(
			setCachedJson(
				c.env.KV,
				`settings:${c.get("workspaceId")}:printer`,
				body,
				300,
			),
		);
		if (fields.length)
			logActivity(c, {
				action: "UPDATE",
				entity: "SETTINGS",
				entityId: "printer",
				details: { fields },
			});
		return ok(c, body, "Printer settings updated");
	},
);

settingRoutes.get(
	"/backup",
	requireInstanceWorkspace,
	requirePermission("settings.manage"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const [row] = await db
			.select()
			.from(schema.settings)
			.where(eq(schema.settings.key, "backup"))
			.limit(1);
		let parsed: ReturnType<typeof backupSettings.safeParse> | null = null;
		if (row) {
			try {
				parsed = backupSettings.safeParse(JSON.parse(row.value) as unknown);
			} catch {
				parsed = null;
			}
		}
		return ok(
			c,
			parsed?.success ? parsed.data : { ...DEFAULT_BACKUP_SETTINGS },
		);
	},
);

settingRoutes.put(
	"/backup",
	requireInstanceWorkspace,
	requirePermission("settings.manage"),
	async (c) => {
		const parsed = backupSettings.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success) return fail(c, "Invalid backup settings", 400);
		const body: BackupSettings = parsed.data;

		const db = createWorkspaceDb(c);
		const fields = changedKeys(
			{ ...DEFAULT_BACKUP_SETTINGS, ...(await readSetting(db, "backup")) },
			body,
		);
		const serialized = JSON.stringify(body);
		await db
			.insert(schema.settings)
			.values({ key: "backup", value: serialized })
			.onConflictDoUpdate({
				target: [schema.settings.workspaceId, schema.settings.key],
				set: { value: serialized, updatedAt: new Date().toISOString() },
			});
		if (fields.length)
			logActivity(c, {
				action: "UPDATE",
				entity: "SETTINGS",
				entityId: "backup",
				details: { fields },
			});
		return ok(c, body, "Backup settings updated");
	},
);
