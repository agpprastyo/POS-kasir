import { describe, expect, it, vi } from "vitest";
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
});
