/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
	formatDateInTimeZone,
	getUtcDayBoundsForTimeZone,
	handleScheduled,
	sanitizeChannelError,
	sendScheduledDailyNotifications,
	shouldRunBackupAt,
} from "../src/cron";
import {
	dispatchDailyReport,
	formatDailyReportText,
	sendTelegramMessage,
	shouldRunAtHour,
} from "../src/lib/notifications";
import { encryptSecret } from "../src/lib/secrets";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

beforeAll(async () => {
	const testEnv = env as TestEnv;
	await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
});

describe("notifications helper (#133)", () => {
	it("formats daily report text with optional sections", () => {
		const text = formatDailyReportText({
			date: "2026-12-27",
			appName: "LokaKas",
			salesTotal: 150000,
			transactionCount: 12,
			lowStockCount: 3,
			shiftsClosedCount: 2,
		});
		expect(text).toContain("LokaKas — Laporan Harian (2026-12-27)");
		expect(text).toContain("150.000");
		expect(text).toContain("12 transaksi");
		expect(text).toContain("Produk hampir habis: 3");
		expect(text).toContain("Shift selesai: 2");
	});

	it("checks schedule hour in configured timezone", () => {
		// 19:00 UTC = 02:00 Asia/Jakarta (WIB, UTC+7)
		const now = new Date("2026-12-27T19:00:00.000Z");
		expect(shouldRunAtHour(now, "Asia/Jakarta", 2)).toBe(true);
		expect(shouldRunAtHour(now, "Asia/Jakarta", 19)).toBe(false);
		expect(shouldRunAtHour(now, "UTC", 19)).toBe(true);
	});

	it("sends Telegram message and never leaks bot token in error", async () => {
		const okFetch = vi.fn(async () => new Response("{}", { status: 200 }));
		await sendTelegramMessage(
			"dummy-bot-token",
			"12345",
			"Halo",
			okFetch as unknown as typeof fetch,
		);
		expect(okFetch).toHaveBeenCalledOnce();

		const failFetch = vi.fn(
			async () => new Response("Unauthorized", { status: 401 }),
		);
		await expect(
			sendTelegramMessage(
				"dummy-bot-token",
				"12345",
				"Halo",
				failFetch as unknown as typeof fetch,
			),
		).rejects.toThrow("Telegram API failed with HTTP 401");
	});

	it("isolates failures between channels", async () => {
		const results = await dispatchDailyReport([
			{
				channel: "email",
				send: async () => {
					throw new Error("SMTP down");
				},
			},
			{
				channel: "telegram",
				send: async () => {},
			},
		]);
		expect(results).toEqual([
			{ channel: "email", ok: false, error: "SMTP down" },
			{ channel: "telegram", ok: true },
		]);
	});

	it("formats report date in workspace timezone across 00:00-06:59 WIB boundary", () => {
		// 17:00 UTC = 00:00 WIB (next day)
		const wibMidnight = new Date("2026-12-27T17:00:00.000Z");
		expect(formatDateInTimeZone(wibMidnight, "Asia/Jakarta")).toBe(
			"2026-12-28",
		);
		expect(formatDateInTimeZone(wibMidnight, "UTC")).toBe("2026-12-27");

		// 23:59 UTC = 06:59 WIB (still next day in WIB)
		const wibEarlyMorning = new Date("2026-12-27T23:59:00.000Z");
		expect(formatDateInTimeZone(wibEarlyMorning, "Asia/Jakarta")).toBe(
			"2026-12-28",
		);
		expect(formatDateInTimeZone(wibEarlyMorning, "UTC")).toBe("2026-12-27");

		// 00:00 UTC = 07:00 WIB (same calendar day)
		const wibMorning = new Date("2026-12-28T00:00:00.000Z");
		expect(formatDateInTimeZone(wibMorning, "Asia/Jakarta")).toBe("2026-12-28");
		expect(formatDateInTimeZone(wibMorning, "UTC")).toBe("2026-12-28");

		// Invalid timezone falls back to UTC date
		expect(formatDateInTimeZone(wibMidnight, "Invalid/Zone")).toBe(
			"2026-12-27",
		);
	});

	it("matches default sendHour 21 in Asia/Jakarta when cron runs hourly", () => {
		// 14:00 UTC = 21:00 WIB
		expect(
			shouldRunAtHour(new Date("2026-12-27T14:00:00.000Z"), "Asia/Jakarta", 21),
		).toBe(true);
		// 19:00 UTC = 02:00 WIB (old single daily cron never matched sendHour 21)
		expect(
			shouldRunAtHour(new Date("2026-12-27T19:00:00.000Z"), "Asia/Jakarta", 21),
		).toBe(false);
	});

	it("sanitizes channel errors without leaking Telegram bot tokens", () => {
		expect(sanitizeChannelError("Telegram API failed with HTTP 401")).toBe(
			"Telegram API failed with HTTP 401",
		);
		expect(
			sanitizeChannelError(
				"fetch failed: https://api.telegram.org/bot123456:SECRET/sendMessage",
			),
		).toBe("fetch failed: https://api.telegram.org/bot[REDACTED]/sendMessage");
	});

	it("computes UTC bounds for a workspace-local day across UTC midnight", () => {
		// 2026-12-28 in Asia/Jakarta (UTC+7) = [2026-12-27 17:00:00, 2026-12-28 17:00:00) UTC
		expect(getUtcDayBoundsForTimeZone("2026-12-28", "Asia/Jakarta")).toEqual({
			startUtc: "2026-12-27 17:00:00",
			endUtc: "2026-12-28 17:00:00",
		});
		expect(getUtcDayBoundsForTimeZone("2026-12-28", "UTC")).toEqual({
			startUtc: "2026-12-28 00:00:00",
			endUtc: "2026-12-29 00:00:00",
		});
	});

	it("gates scheduled backups to 19:00 UTC only", async () => {
		expect(shouldRunBackupAt(new Date("2026-12-27T19:00:00.000Z"))).toBe(true);
		expect(shouldRunBackupAt(new Date("2026-12-27T14:00:00.000Z"))).toBe(false);
		expect(shouldRunBackupAt(new Date("2026-12-27T00:00:00.000Z"))).toBe(false);

		const put = vi.fn(async () => ({ size: 1, uploaded: new Date() }));
		const testEnv = {
			...(env as unknown as Env),
			BACKUP_PASSPHRASE: "test-passphrase-for-backup-gate",
			R2: { put, list: vi.fn(async () => ({ objects: [], truncated: false })) },
		} as unknown as Env & { BACKUP_PASSPHRASE?: string };

		// At 14:00 UTC (21:00 WIB), handleScheduled must NOT run backups.
		await handleScheduled(
			{
				scheduledTime: Date.parse("2026-12-27T14:00:00.000Z"),
			} as ScheduledController,
			testEnv,
			{} as ExecutionContext,
		);
		expect(put).not.toHaveBeenCalled();

		// Invalid Date never throws or triggers backups.
		expect(shouldRunBackupAt(new Date(Number.NaN))).toBe(false);

		// At 19:00 UTC (numeric ms scheduledTime), handleScheduled runs backups.
		await handleScheduled(
			{
				scheduledTime: Date.parse("2026-12-27T19:00:00.000Z"),
			} as ScheduledController,
			testEnv,
			{} as ExecutionContext,
		);
		expect(put).toHaveBeenCalled();

		// Invalid/NaN scheduledTime falls back cleanly to current time without throwing.
		put.mockClear();
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date("2026-12-27T14:00:00.000Z"));
			await handleScheduled(
				{ scheduledTime: Number.NaN } as ScheduledController,
				testEnv,
				{} as ExecutionContext,
			);
			expect(put).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("sendScheduledDailyNotifications timezone aggregation (#1005)", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("aggregates sales and closed shifts using workspace-local day bounds at 01:00 WIB", async () => {
		const secret = "test-secret-for-notifications-1005";
		const encToken = await encryptSecret("dummy-bot-token", secret);
		const db = (env as unknown as Env).DB;
		const wsId = `ws-notif-${crypto.randomUUID()}`;
		const userId = `u-notif-${crypto.randomUUID()}`;

		await db
			.prepare("INSERT INTO workspaces (id, name, slug) VALUES (?, ?, ?)")
			.bind(wsId, "WIB Cafe", wsId)
			.run();
		await db
			.prepare(
				"INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)",
			)
			.bind(
				userId,
				"Kasir WIB",
				`${userId}@example.test`,
				1700000000000,
				1700000000000,
			)
			.run();
		await db
			.prepare(
				"INSERT INTO settings (workspace_id, key, value) VALUES (?, 'general', ?)",
			)
			.bind(
				wsId,
				JSON.stringify({ appName: "WIB Cafe", timezone: "Asia/Jakarta" }),
			)
			.run();
		await db
			.prepare(
				"INSERT INTO settings (workspace_id, key, value) VALUES (?, 'notifications', ?)",
			)
			.bind(
				wsId,
				JSON.stringify({
					enabled: true,
					sendHour: 1,
					includeSales: true,
					includeLowStock: false,
					includeShifts: true,
					telegramEnabled: true,
					telegramBotTokenEnc: encToken,
					telegramChatId: "12345",
				}),
			)
			.run();

		// 2026-12-27 16:59:59 UTC = 2026-12-27 23:59:59 WIB (previous local day -> excluded)
		await db
			.prepare(
				"INSERT INTO orders (id, workspace_id, order_number, gross_total, discount_amount, net_total, status, created_at) VALUES (?, ?, ?, 50000, 0, 50000, 'paid', ?)",
			)
			.bind(
				crypto.randomUUID(),
				wsId,
				`ORD-PREV-${wsId}`,
				"2026-12-27 16:59:59",
			)
			.run();
		// 2026-12-27 17:30:00 UTC = 2026-12-28 00:30:00 WIB (current local day despite UTC date 27 -> included)
		await db
			.prepare(
				"INSERT INTO orders (id, workspace_id, order_number, gross_total, discount_amount, net_total, status, created_at) VALUES (?, ?, ?, 75000, 0, 75000, 'paid', ?)",
			)
			.bind(crypto.randomUUID(), wsId, `ORD-CUR-${wsId}`, "2026-12-27 17:30:00")
			.run();

		// Closed shift: previous local day (excluded) and current local day in ISO format (included)
		await db
			.prepare(
				"INSERT INTO shifts (id, workspace_id, user_id, status, starting_cash, start_time, end_time) VALUES (?, ?, ?, 'closed', 0, ?, ?)",
			)
			.bind(
				crypto.randomUUID(),
				wsId,
				userId,
				"2026-12-27 10:00:00",
				"2026-12-27T16:30:00.000Z",
			)
			.run();
		await db
			.prepare(
				"INSERT INTO shifts (id, workspace_id, user_id, status, starting_cash, start_time, end_time) VALUES (?, ?, ?, 'closed', 0, ?, ?)",
			)
			.bind(
				crypto.randomUUID(),
				wsId,
				userId,
				"2026-12-27 17:00:00",
				"2026-12-27T17:45:00.000Z",
			)
			.run();

		let sentText = "";
		vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
			const body = JSON.parse(String(init?.body ?? "{}")) as { text?: string };
			sentText = body.text ?? "";
			return new Response("{}", { status: 200 });
		});

		// 2026-12-27T18:00:00.000Z = 2026-12-28 01:00 WIB
		await sendScheduledDailyNotifications(
			{
				...(env as unknown as Env),
				BETTER_AUTH_SECRET: secret,
			},
			new Date("2026-12-27T18:00:00.000Z"),
		);

		expect(sentText).toContain("WIB Cafe — Laporan Harian (2026-12-28)");
		expect(sentText).toContain("Penjualan: Rp 75.000 (1 transaksi)");
		expect(sentText).toContain("Shift selesai: 1");
	});
});
