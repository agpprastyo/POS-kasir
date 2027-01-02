import { describe, expect, it, vi } from "vitest";
import { formatDateInTimeZone, sanitizeChannelError } from "../src/cron";
import {
	dispatchDailyReport,
	formatDailyReportText,
	sendTelegramMessage,
	shouldRunAtHour,
} from "../src/lib/notifications";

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
});
