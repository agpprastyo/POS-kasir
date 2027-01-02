import { and, eq, isNull, lt, lte, sql } from "drizzle-orm";
import { createDb, schema } from "./db";
import { runScheduledBackups, safeErrorMessage } from "./lib/backup";
import {
	dispatchDailyReport,
	formatDailyReportText,
	sendTelegramMessage,
	shouldRunAtHour,
} from "./lib/notifications";
import { decryptSecret } from "./lib/secrets";
import { sendMail } from "./lib/smtp";
import { IDEMPOTENCY_TTL_MS } from "./middleware/idempotency";
import { expectedCashSql } from "./routes/shifts";

const LOW_STOCK_THRESHOLD = 5;

/** Scheduled backups run once daily at 19:00 UTC (02:00 WIB) while the cron trigger fires hourly. */
export const BACKUP_UTC_HOUR = 19;

export function shouldRunBackupAt(now: Date): boolean {
	return (
		Number.isFinite(now.getTime()) && now.getUTCHours() === BACKUP_UTC_HOUR
	);
}

export async function handleScheduled(
	controller: ScheduledController,
	env: Env & { BACKUP_PASSPHRASE?: string },
	_ctx: ExecutionContext,
): Promise<void> {
	const scheduled =
		typeof controller.scheduledTime === "number" &&
		Number.isFinite(controller.scheduledTime)
			? new Date(controller.scheduledTime)
			: new Date();
	const now = Number.isFinite(scheduled.getTime()) ? scheduled : new Date();
	const failures: unknown[] = [];
	const step = async (event: string, fn: () => Promise<unknown>) => {
		try {
			await fn();
		} catch (err) {
			failures.push(err);
			console.error(
				JSON.stringify({
					event: `${event}_failed`,
					message: safeErrorMessage(err),
					timestamp: new Date().toISOString(),
				}),
			);
		}
	};

	// Backup first and isolated: a failing shift/idempotency step must not skip it, and vice versa.
	// Harian selalu, mingguan Minggu, bulanan tanggal 1 (UTC; hanya pada 19:00 UTC = 02:00 WIB walau cron berjalan per jam).
	if (shouldRunBackupAt(now)) {
		await step("cron_backup", async () => {
			const { made, failed } = await runScheduledBackups(env);
			console.log(
				JSON.stringify({
					event: "cron_backup",
					kinds: made.map((b) => b.kind),
					keys: made.map((b) => b.key),
					timestamp: new Date().toISOString(),
				}),
			);
			if (failed.length > 0) throw failed[0]?.error;
		});
	}

	await step("cron_auto_close_shifts", () => closeStaleShifts(env));
	await step("cron_cleanup_idempotency_keys", () => cleanupIdempotency(env));
	await step("cron_daily_notifications", () =>
		sendScheduledDailyNotifications(env, now),
	);

	if (failures.length > 0) {
		throw new Error(
			`cron: ${failures.length} step(s) failed: ${failures.map((e) => safeErrorMessage(e)).join(" | ")}`,
		);
	}
}

function parseJson(raw: string | undefined): Record<string, unknown> {
	if (!raw) return {};
	try {
		return JSON.parse(raw) as Record<string, unknown>;
	} catch {
		return {};
	}
}

/** Format a Date as `YYYY-MM-DD` in the given IANA timezone, falling back to UTC if invalid. */
export function formatDateInTimeZone(now: Date, timezone: string): string {
	try {
		const parts = new Intl.DateTimeFormat("en-US", {
			timeZone: timezone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
		}).formatToParts(now);
		const year = parts.find((p) => p.type === "year")?.value;
		const month = parts.find((p) => p.type === "month")?.value;
		const day = parts.find((p) => p.type === "day")?.value;
		if (year && month && day) return `${year}-${month}-${day}`;
	} catch {
		// Fall through to UTC date if timezone is invalid.
	}
	return now.toISOString().slice(0, 10);
}

function getTimeZoneOffsetMs(utcMs: number, timezone: string): number {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	}).formatToParts(new Date(utcMs));
	const get = (type: string) =>
		Number(parts.find((p) => p.type === type)?.value ?? 0);
	const hour = get("hour") % 24;
	const asUtc = Date.UTC(
		get("year"),
		get("month") - 1,
		get("day"),
		hour,
		get("minute"),
		get("second"),
	);
	return asUtc - utcMs;
}

function zonedMidnightToUtcMs(
	year: number,
	month: number,
	day: number,
	timezone: string,
): number {
	const naiveUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
	try {
		const offset1 = getTimeZoneOffsetMs(naiveUtc, timezone);
		const guess = naiveUtc - offset1;
		// Refine once in case the target midnight crosses a DST transition.
		const offset2 = getTimeZoneOffsetMs(guess, timezone);
		return naiveUtc - offset2;
	} catch {
		return naiveUtc;
	}
}

const toSqlDateTime = (ms: number): string =>
	new Date(ms).toISOString().slice(0, 19).replace("T", " ");

/**
 * Compute half-open UTC bounds `[startUtc, endUtc)` in SQLite `YYYY-MM-DD HH:MM:SS`
 * format for a calendar date `YYYY-MM-DD` in the given IANA timezone.
 */
export function getUtcDayBoundsForTimeZone(
	dateStr: string,
	timezone: string,
): { startUtc: string; endUtc: string } {
	const [y = 0, m = 1, d = 1] = dateStr.split("-").map(Number);
	const startMs = zonedMidnightToUtcMs(y, m, d, timezone);
	const nextDay = new Date(Date.UTC(y, m - 1, d + 1));
	const endMs = zonedMidnightToUtcMs(
		nextDay.getUTCFullYear(),
		nextDay.getUTCMonth() + 1,
		nextDay.getUTCDate(),
		timezone,
	);
	return {
		startUtc: toSqlDateTime(startMs),
		endUtc: toSqlDateTime(endMs),
	};
}

/** Sanitize channel failure message before logging: strips Drizzle params and redacts Telegram bot tokens. */
export function sanitizeChannelError(err: string): string {
	return safeErrorMessage(err).replace(/\/bot[^/\s]+/gi, "/bot[REDACTED]");
}

export async function sendScheduledDailyNotifications(
	env: Env & { BETTER_AUTH_SECRET?: string },
	now: Date,
): Promise<void> {
	if (!env.BETTER_AUTH_SECRET) return;
	const db = createDb(env.DB);
	const rows = await db
		.select()
		.from(schema.settings)
		.where(eq(schema.settings.key, "notifications"));

	let sentWorkspaces = 0;

	for (const row of rows) {
		const cfg = parseJson(row.value);
		if (!cfg.enabled) continue;

		const wsId = row.workspaceId;
		const [generalRow] = await db
			.select()
			.from(schema.settings)
			.where(
				and(
					eq(schema.settings.workspaceId, wsId),
					eq(schema.settings.key, "general"),
				),
			)
			.limit(1);
		const general = parseJson(generalRow?.value);
		const timezone =
			typeof general.timezone === "string" && general.timezone.trim()
				? general.timezone
				: "Asia/Jakarta";
		const sendHour =
			typeof cfg.sendHour === "number" &&
			cfg.sendHour >= 0 &&
			cfg.sendHour <= 23
				? cfg.sendHour
				: 21;

		if (!shouldRunAtHour(now, timezone, sendHour)) continue;

		const date = formatDateInTimeZone(now, timezone);
		const { startUtc, endUtc } = getUtcDayBoundsForTimeZone(date, timezone);

		const appName =
			typeof general.appName === "string" && general.appName.trim()
				? general.appName
				: (env.APP_NAME ?? "LokaKas");

		let salesTotal: number | undefined;
		let transactionCount: number | undefined;
		if (cfg.includeSales !== false) {
			const [agg] = await db
				.select({
					total: sql<number>`coalesce(sum(${schema.orders.netTotal}), 0)`,
					count: sql<number>`count(*)`,
				})
				.from(schema.orders)
				.where(
					and(
						eq(schema.orders.workspaceId, wsId),
						eq(schema.orders.status, "paid"),
						sql`datetime(${schema.orders.createdAt}) >= ${startUtc}`,
						sql`datetime(${schema.orders.createdAt}) < ${endUtc}`,
					),
				);
			salesTotal = Number(agg?.total ?? 0);
			transactionCount = Number(agg?.count ?? 0);
		}

		let lowStockCount: number | undefined;
		if (cfg.includeLowStock !== false) {
			const [low] = await db
				.select({ count: sql<number>`count(*)` })
				.from(schema.products)
				.where(
					and(
						eq(schema.products.workspaceId, wsId),
						isNull(schema.products.deletedAt),
						lte(schema.products.stock, LOW_STOCK_THRESHOLD),
					),
				);
			lowStockCount = Number(low?.count ?? 0);
		}

		let shiftsClosedCount: number | undefined;
		if (cfg.includeShifts !== false) {
			const [sh] = await db
				.select({ count: sql<number>`count(*)` })
				.from(schema.shifts)
				.where(
					and(
						eq(schema.shifts.workspaceId, wsId),
						eq(schema.shifts.status, "closed"),
						sql`datetime(${schema.shifts.endTime}) >= ${startUtc}`,
						sql`datetime(${schema.shifts.endTime}) < ${endUtc}`,
					),
				);
			shiftsClosedCount = Number(sh?.count ?? 0);
		}

		const text = formatDailyReportText({
			date,
			appName,
			salesTotal,
			transactionCount,
			lowStockCount,
			shiftsClosedCount,
		});

		const senders: Array<{
			channel: "email" | "telegram";
			send: () => Promise<void>;
		}> = [];

		if (
			cfg.telegramEnabled &&
			typeof cfg.telegramBotTokenEnc === "string" &&
			typeof cfg.telegramChatId === "string" &&
			cfg.telegramChatId
		) {
			const enc = cfg.telegramBotTokenEnc;
			const chatId = cfg.telegramChatId;
			const secret = env.BETTER_AUTH_SECRET;
			senders.push({
				channel: "telegram",
				send: async () => {
					const token = await decryptSecret(enc, secret);
					await sendTelegramMessage(token, chatId, text);
				},
			});
		}

		const recipients = Array.isArray(cfg.emailRecipients)
			? cfg.emailRecipients.filter((x): x is string => typeof x === "string")
			: [];
		if (cfg.emailEnabled && recipients.length > 0) {
			const [smtpRow] = await db
				.select()
				.from(schema.settings)
				.where(
					and(
						eq(schema.settings.workspaceId, wsId),
						eq(schema.settings.key, "smtp"),
					),
				)
				.limit(1);
			const smtp = parseJson(smtpRow?.value);
			if (
				typeof smtp.host === "string" &&
				typeof smtp.username === "string" &&
				typeof smtp.fromEmail === "string" &&
				typeof smtp.passwordEnc === "string"
			) {
				const host = smtp.host;
				const port = smtp.port === 465 ? 465 : 587;
				const secure =
					typeof smtp.secure === "boolean" ? smtp.secure : port === 465;
				const username = smtp.username;
				const fromEmail = smtp.fromEmail;
				const fromName =
					typeof smtp.fromName === "string" && smtp.fromName
						? smtp.fromName
						: undefined;
				const passwordEnc = smtp.passwordEnc;
				const secret = env.BETTER_AUTH_SECRET;
				senders.push({
					channel: "email",
					send: async () => {
						const password = await decryptSecret(passwordEnc, secret);
						for (const to of recipients) {
							await sendMail(
								{ host, port, secure, username, password, fromEmail, fromName },
								{
									to,
									subject: `${appName} — Laporan Harian (${date})`,
									text,
								},
							);
						}
					},
				});
			}
		}

		if (senders.length > 0) {
			const results = await dispatchDailyReport(senders);
			sentWorkspaces++;
			console.log(
				JSON.stringify({
					event: "cron_daily_notification",
					workspaceId: wsId,
					results: results.map((r) => ({
						channel: r.channel,
						ok: r.ok,
						...(r.ok || !r.error
							? {}
							: { error: sanitizeChannelError(r.error) }),
					})),
					timestamp: new Date().toISOString(),
				}),
			);
		}
	}

	console.log(
		JSON.stringify({
			event: "cron_daily_notifications",
			sentWorkspaces,
			timestamp: new Date().toISOString(),
		}),
	);
}

// Maintenance over every workspace on purpose (stale shifts and expired keys are global facts); allowlisted in scripts/check-schema-gates.sh.
export async function closeStaleShifts(env: Env) {
	const db = createDb(env.DB);
	// Auto-close shifts that have been open for more than 12 hours
	// Use SQLite datetime('now', '-12 hours') to match shifts.startTime format (YYYY-MM-DD HH:MM:SS)
	const closed = await db
		.update(schema.shifts)
		.set({
			status: "closed",
			expectedCash: expectedCashSql,
			endTime: sql`datetime('now')`,
			notes: "Auto-closed by daily cron",
			updatedAt: sql`datetime('now')`,
		})
		.where(
			and(
				eq(schema.shifts.status, "open"),
				lt(schema.shifts.startTime, sql`datetime('now', '-12 hours')`),
			),
		)
		.returning({ id: schema.shifts.id });

	console.log(
		JSON.stringify({
			event: "cron_auto_close_shifts",
			closedCount: closed.length,
			timestamp: new Date().toISOString(),
		}),
	);
}

async function cleanupIdempotency(env: Env) {
	const expired = await env.DB.prepare(
		"DELETE FROM idempotency_keys WHERE created_at < ?",
	)
		.bind(Date.now() - IDEMPOTENCY_TTL_MS)
		.run();

	console.log(
		JSON.stringify({
			event: "cron_cleanup_idempotency_keys",
			deletedCount: expired.meta.changes,
			timestamp: new Date().toISOString(),
		}),
	);
}
