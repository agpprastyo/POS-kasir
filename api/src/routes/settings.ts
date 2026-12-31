import {
	type BackupSettings,
	type BrandingSettings,
	backupSettings,
	brandingSettings,
	DEFAULT_BACKUP_SETTINGS,
	DEFAULT_TAX_SETTINGS,
	type GeneralSettings,
	generalSettings,
	type LogoUpload,
	type MidtransSettingsResponse,
	midtransSettingsUpdate,
	type NotificationSettingsResponse,
	notificationSettingsUpdate,
	type PrinterSettings,
	printerSettings,
	type SmtpSettingsResponse,
	smtpSettingsUpdate,
	smtpTestEmailRequest,
	type TaxSettings,
	taxSettings,
} from "@lokakas/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { getCachedJson, setCachedJson } from "../lib/cache";
import { createWorkspaceDb, type WorkspaceDb } from "../lib/db";
import {
	dispatchDailyReport,
	formatDailyReportText,
	sendTelegramMessage,
} from "../lib/notifications";
import { fail, ok } from "../lib/response";
import { decryptSecret, encryptSecret } from "../lib/secrets";
import { checkEmailDns, sendMail } from "../lib/smtp";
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

		let value: BrandingSettings = { storeName: c.env.APP_NAME ?? "LokaKas" };
		if (row) {
			try {
				value = JSON.parse(row.value) as BrandingSettings;
			} catch {
				// fallback to default branding on corrupt JSON
			}
		}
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

		let value: PrinterSettings = { mode: "web_bluetooth", paperWidth: 58 };
		if (row) {
			try {
				value = JSON.parse(row.value) as PrinterSettings;
			} catch {
				// fallback to default printer settings on corrupt JSON
			}
		}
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
				return ok(c, { ...DEFAULT_BACKUP_SETTINGS });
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

const DEFAULT_TIMEZONE = "Asia/Jakarta";

settingRoutes.get(
	"/general",
	requirePermission("settings.manage"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const stored = await readSetting(db, "general");
		const value: GeneralSettings = {
			appName:
				typeof stored.appName === "string" && stored.appName.trim()
					? stored.appName
					: (c.env.APP_NAME ?? "LokaKas"),
			timezone:
				typeof stored.timezone === "string" && stored.timezone.trim()
					? stored.timezone
					: DEFAULT_TIMEZONE,
		};
		return ok(c, value);
	},
);

settingRoutes.put(
	"/general",
	requirePermission("settings.manage"),
	async (c) => {
		const parsed = generalSettings.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success) return fail(c, "Invalid general settings", 400);
		const body = parsed.data;

		const db = createWorkspaceDb(c);
		const fields = changedKeys(await readSetting(db, "general"), body);
		const serialized = JSON.stringify(body);
		await db
			.insert(schema.settings)
			.values({ key: "general", value: serialized })
			.onConflictDoUpdate({
				target: [schema.settings.workspaceId, schema.settings.key],
				set: { value: serialized, updatedAt: new Date().toISOString() },
			});
		if (fields.length)
			logActivity(c, {
				action: "UPDATE",
				entity: "SETTINGS",
				entityId: "general",
				details: { fields },
			});
		return ok(c, body, "General settings updated");
	},
);

settingRoutes.get(
	"/midtrans",
	requirePermission("settings.manage"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const stored = await readSetting(db, "midtrans");
		const hasDbKey =
			typeof stored.serverKeyEnc === "string" && stored.serverKeyEnc.length > 0;
		const hasEnvKey = Boolean(c.env.MIDTRANS_SERVER_KEY);
		const isProduction =
			typeof stored.isProduction === "boolean"
				? stored.isProduction
				: c.env.MIDTRANS_IS_PRODUCTION === "true";
		const res: MidtransSettingsResponse = {
			isProduction,
			serverKeySet: hasDbKey || hasEnvKey,
			source: hasDbKey ? "db" : hasEnvKey ? "env" : "none",
		};
		return ok(c, res);
	},
);

settingRoutes.put(
	"/midtrans",
	requirePermission("settings.manage"),
	async (c) => {
		const parsed = midtransSettingsUpdate.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success) return fail(c, "Invalid Midtrans settings", 400);
		const body = parsed.data;

		const db = createWorkspaceDb(c);
		const before = await readSetting(db, "midtrans");
		let serverKeyEnc =
			typeof before.serverKeyEnc === "string" ? before.serverKeyEnc : undefined;
		const fields: string[] = [];

		if (before.isProduction !== body.isProduction) {
			fields.push("isProduction");
		}
		if (body.clearServerKey) {
			if (serverKeyEnc) fields.push("serverKey");
			serverKeyEnc = undefined;
		} else if (body.serverKey && body.serverKey.length > 0) {
			if (!c.env.BETTER_AUTH_SECRET) {
				return fail(c, "Encryption secret is not configured", 500);
			}
			serverKeyEnc = await encryptSecret(
				body.serverKey,
				c.env.BETTER_AUTH_SECRET,
			);
			fields.push("serverKey");
		}

		const next: Record<string, unknown> = {
			isProduction: body.isProduction,
			...(serverKeyEnc ? { serverKeyEnc } : {}),
		};
		const serialized = JSON.stringify(next);
		await db
			.insert(schema.settings)
			.values({ key: "midtrans", value: serialized })
			.onConflictDoUpdate({
				target: [schema.settings.workspaceId, schema.settings.key],
				set: { value: serialized, updatedAt: new Date().toISOString() },
			});

		// Never log secret values; only record field names and status.
		if (fields.length)
			logActivity(c, {
				action: "UPDATE",
				entity: "SETTINGS",
				entityId: "midtrans",
				details: {
					fields,
					...(fields.includes("serverKey") && {
						serverKey: serverKeyEnc ? "set" : "removed",
					}),
				},
			});

		const hasEnvKey = Boolean(c.env.MIDTRANS_SERVER_KEY);
		const res: MidtransSettingsResponse = {
			isProduction: body.isProduction,
			serverKeySet: Boolean(serverKeyEnc) || hasEnvKey,
			source: serverKeyEnc ? "db" : hasEnvKey ? "env" : "none",
		};
		return ok(c, res, "Midtrans settings updated");
	},
);

function toSmtpResponse(stored: Record<string, unknown>): SmtpSettingsResponse {
	const port = stored.port === 465 ? 465 : 587;
	return {
		host: typeof stored.host === "string" ? stored.host : "",
		port,
		secure: typeof stored.secure === "boolean" ? stored.secure : port === 465,
		username: typeof stored.username === "string" ? stored.username : "",
		passwordSet:
			typeof stored.passwordEnc === "string" && stored.passwordEnc.length > 0,
		fromEmail: typeof stored.fromEmail === "string" ? stored.fromEmail : "",
		fromName: typeof stored.fromName === "string" ? stored.fromName : "",
		dkimSelector:
			typeof stored.dkimSelector === "string" ? stored.dkimSelector : "",
	};
}

settingRoutes.get("/smtp", requirePermission("settings.manage"), async (c) => {
	const db = createWorkspaceDb(c);
	const stored = await readSetting(db, "smtp");
	return ok(c, toSmtpResponse(stored));
});

settingRoutes.put("/smtp", requirePermission("settings.manage"), async (c) => {
	const parsed = smtpSettingsUpdate.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success) return fail(c, "Invalid SMTP settings", 400);
	const body = parsed.data;

	const db = createWorkspaceDb(c);
	const before = await readSetting(db, "smtp");
	let passwordEnc =
		typeof before.passwordEnc === "string" ? before.passwordEnc : undefined;
	const fields: string[] = [];

	for (const k of [
		"host",
		"port",
		"secure",
		"username",
		"fromEmail",
		"fromName",
		"dkimSelector",
	] as const) {
		if (before[k] !== body[k]) fields.push(k);
	}

	if (body.clearPassword) {
		if (passwordEnc) fields.push("password");
		passwordEnc = undefined;
	} else if (body.password && body.password.length > 0) {
		if (!c.env.BETTER_AUTH_SECRET) {
			return fail(c, "Encryption secret is not configured", 500);
		}
		passwordEnc = await encryptSecret(body.password, c.env.BETTER_AUTH_SECRET);
		fields.push("password");
	}

	const next: Record<string, unknown> = {
		host: body.host,
		port: body.port,
		secure: body.secure,
		username: body.username,
		fromEmail: body.fromEmail,
		fromName: body.fromName ?? "",
		dkimSelector: body.dkimSelector ?? "",
		...(passwordEnc ? { passwordEnc } : {}),
	};
	const serialized = JSON.stringify(next);
	await db
		.insert(schema.settings)
		.values({ key: "smtp", value: serialized })
		.onConflictDoUpdate({
			target: [schema.settings.workspaceId, schema.settings.key],
			set: { value: serialized, updatedAt: new Date().toISOString() },
		});

	if (fields.length)
		logActivity(c, {
			action: "UPDATE",
			entity: "SETTINGS",
			entityId: "smtp",
			details: {
				fields,
				...(fields.includes("password") && {
					password: passwordEnc ? "set" : "removed",
				}),
			},
		});

	return ok(c, toSmtpResponse(next), "SMTP settings updated");
});

settingRoutes.post(
	"/smtp/check-dns",
	requirePermission("settings.manage"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const stored = await readSetting(db, "smtp");
		const fromEmail =
			typeof stored.fromEmail === "string" ? stored.fromEmail : "";
		if (!fromEmail) return fail(c, "SMTP fromEmail is not configured", 400);
		const dkimSelector =
			typeof stored.dkimSelector === "string" ? stored.dkimSelector : undefined;
		const username =
			typeof stored.username === "string" ? stored.username : undefined;
		const result = await checkEmailDns(fromEmail, dkimSelector, username);
		return ok(c, result);
	},
);

settingRoutes.post(
	"/smtp/test",
	requirePermission("settings.manage"),
	async (c) => {
		const parsed = smtpTestEmailRequest.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success) return fail(c, "Invalid recipient email", 400);

		const db = createWorkspaceDb(c);
		const stored = await readSetting(db, "smtp");
		const cfg = toSmtpResponse(stored);
		if (!cfg.host || !cfg.username || !cfg.fromEmail || !cfg.passwordSet) {
			return fail(c, "SMTP is not fully configured", 400);
		}
		if (!c.env.BETTER_AUTH_SECRET) {
			return fail(c, "Encryption secret is not configured", 500);
		}

		try {
			const password = await decryptSecret(
				stored.passwordEnc as string,
				c.env.BETTER_AUTH_SECRET,
			);
			await sendMail(
				{
					host: cfg.host,
					port: cfg.port,
					secure: cfg.secure,
					username: cfg.username,
					password,
					fromEmail: cfg.fromEmail,
					fromName: cfg.fromName || undefined,
				},
				{
					to: parsed.data.to,
					subject: "LokaKas SMTP Test",
					text: "Ini adalah email uji dari pengaturan SMTP LokaKas.",
				},
			);
			return ok(c, { sent: true }, "Test email sent");
		} catch (err) {
			const message = err instanceof Error ? err.message : "SMTP send failed";
			console.error("smtp test failed:", message);
			return fail(c, message, 502);
		}
	},
);

function toNotificationResponse(
	stored: Record<string, unknown>,
): NotificationSettingsResponse {
	return {
		enabled: Boolean(stored.enabled),
		sendHour:
			typeof stored.sendHour === "number" &&
			stored.sendHour >= 0 &&
			stored.sendHour <= 23
				? stored.sendHour
				: 21,
		emailEnabled: Boolean(stored.emailEnabled),
		emailRecipients: Array.isArray(stored.emailRecipients)
			? stored.emailRecipients.filter((x): x is string => typeof x === "string")
			: [],
		telegramEnabled: Boolean(stored.telegramEnabled),
		telegramBotTokenSet:
			typeof stored.telegramBotTokenEnc === "string" &&
			stored.telegramBotTokenEnc.length > 0,
		telegramChatId:
			typeof stored.telegramChatId === "string" ? stored.telegramChatId : "",
		includeSales: stored.includeSales !== false,
		includeLowStock: stored.includeLowStock !== false,
		includeShifts: stored.includeShifts !== false,
	};
}

settingRoutes.get(
	"/notifications",
	requirePermission("settings.manage"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const stored = await readSetting(db, "notifications");
		return ok(c, toNotificationResponse(stored));
	},
);

settingRoutes.put(
	"/notifications",
	requirePermission("settings.manage"),
	async (c) => {
		const parsed = notificationSettingsUpdate.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success) return fail(c, "Invalid notification settings", 400);
		const body = parsed.data;

		const db = createWorkspaceDb(c);
		const before = await readSetting(db, "notifications");
		let telegramBotTokenEnc =
			typeof before.telegramBotTokenEnc === "string"
				? before.telegramBotTokenEnc
				: undefined;
		const fields: string[] = [];

		for (const k of [
			"enabled",
			"sendHour",
			"emailEnabled",
			"emailRecipients",
			"telegramEnabled",
			"telegramChatId",
			"includeSales",
			"includeLowStock",
			"includeShifts",
		] as const) {
			if (JSON.stringify(before[k]) !== JSON.stringify(body[k])) fields.push(k);
		}

		if (body.clearTelegramBotToken) {
			if (telegramBotTokenEnc) fields.push("telegramBotToken");
			telegramBotTokenEnc = undefined;
		} else if (body.telegramBotToken && body.telegramBotToken.length > 0) {
			if (!c.env.BETTER_AUTH_SECRET) {
				return fail(c, "Encryption secret is not configured", 500);
			}
			telegramBotTokenEnc = await encryptSecret(
				body.telegramBotToken,
				c.env.BETTER_AUTH_SECRET,
			);
			fields.push("telegramBotToken");
		}

		const next: Record<string, unknown> = {
			enabled: body.enabled,
			sendHour: body.sendHour,
			emailEnabled: body.emailEnabled,
			emailRecipients: body.emailRecipients,
			telegramEnabled: body.telegramEnabled,
			telegramChatId: body.telegramChatId ?? "",
			includeSales: body.includeSales,
			includeLowStock: body.includeLowStock,
			includeShifts: body.includeShifts,
			...(telegramBotTokenEnc ? { telegramBotTokenEnc } : {}),
		};
		const serialized = JSON.stringify(next);
		await db
			.insert(schema.settings)
			.values({ key: "notifications", value: serialized })
			.onConflictDoUpdate({
				target: [schema.settings.workspaceId, schema.settings.key],
				set: { value: serialized, updatedAt: new Date().toISOString() },
			});

		if (fields.length)
			logActivity(c, {
				action: "UPDATE",
				entity: "SETTINGS",
				entityId: "notifications",
				details: {
					fields,
					...(fields.includes("telegramBotToken") && {
						telegramBotToken: telegramBotTokenEnc ? "set" : "removed",
					}),
				},
			});

		return ok(c, toNotificationResponse(next), "Notification settings updated");
	},
);

settingRoutes.post(
	"/notifications/test",
	requirePermission("settings.manage"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const notifStored = await readSetting(db, "notifications");
		const cfg = toNotificationResponse(notifStored);
		const general = await readSetting(db, "general");
		const appName =
			typeof general.appName === "string" && general.appName.trim()
				? general.appName
				: (c.env.APP_NAME ?? "LokaKas");
		const today = new Date().toISOString().slice(0, 10);
		const text = formatDailyReportText({
			date: today,
			appName,
			salesTotal: cfg.includeSales ? 125000 : undefined,
			transactionCount: cfg.includeSales ? 5 : undefined,
			lowStockCount: cfg.includeLowStock ? 2 : undefined,
			shiftsClosedCount: cfg.includeShifts ? 1 : undefined,
		});

		const senders: Array<{
			channel: "email" | "telegram";
			send: () => Promise<void>;
		}> = [];

		if (cfg.telegramEnabled && cfg.telegramBotTokenSet && cfg.telegramChatId) {
			senders.push({
				channel: "telegram",
				send: async () => {
					if (!c.env.BETTER_AUTH_SECRET) {
						throw new Error("Encryption secret is not configured");
					}
					const token = await decryptSecret(
						notifStored.telegramBotTokenEnc as string,
						c.env.BETTER_AUTH_SECRET,
					);
					await sendTelegramMessage(token, cfg.telegramChatId, text);
				},
			});
		}

		if (cfg.emailEnabled && cfg.emailRecipients.length > 0) {
			const smtpStored = await readSetting(db, "smtp");
			const smtp = toSmtpResponse(smtpStored);
			if (smtp.host && smtp.username && smtp.fromEmail && smtp.passwordSet) {
				senders.push({
					channel: "email",
					send: async () => {
						if (!c.env.BETTER_AUTH_SECRET) {
							throw new Error("Encryption secret is not configured");
						}
						const password = await decryptSecret(
							smtpStored.passwordEnc as string,
							c.env.BETTER_AUTH_SECRET,
						);
						for (const to of cfg.emailRecipients) {
							await sendMail(
								{
									host: smtp.host,
									port: smtp.port,
									secure: smtp.secure,
									username: smtp.username,
									password,
									fromEmail: smtp.fromEmail,
									fromName: smtp.fromName || undefined,
								},
								{
									to,
									subject: `${appName} — Tes Laporan Harian (${today})`,
									text,
								},
							);
						}
					},
				});
			}
		}

		if (senders.length === 0) {
			return fail(c, "No notification channel is configured", 400);
		}
		const results = await dispatchDailyReport(senders);
		return ok(c, { results });
	},
);

settingRoutes.get(
	"/tax",
	requirePermission("pos.use", "data.read", "settings.manage"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const stored = await readSetting(db, "tax");
		const parsed = taxSettings.safeParse(stored);
		return ok(c, parsed.success ? parsed.data : { ...DEFAULT_TAX_SETTINGS });
	},
);

settingRoutes.put("/tax", requirePermission("settings.manage"), async (c) => {
	const parsed = taxSettings.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) return fail(c, "Invalid tax settings", 400);
	const body: TaxSettings = parsed.data;

	const db = createWorkspaceDb(c);
	const fields = changedKeys(
		{ ...DEFAULT_TAX_SETTINGS, ...(await readSetting(db, "tax")) },
		body,
	);
	const serialized = JSON.stringify(body);
	await db
		.insert(schema.settings)
		.values({ key: "tax", value: serialized })
		.onConflictDoUpdate({
			target: [schema.settings.workspaceId, schema.settings.key],
			set: { value: serialized, updatedAt: new Date().toISOString() },
		});
	if (fields.length)
		logActivity(c, {
			action: "UPDATE",
			entity: "SETTINGS",
			entityId: "tax",
			details: { fields },
		});
	return ok(c, body, "Tax settings updated");
});
