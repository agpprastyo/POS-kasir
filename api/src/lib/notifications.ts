// Daily report formatting and multi-channel dispatch (email + Telegram).
// Never log or throw Telegram bot tokens or SMTP passwords.

export interface DailyReportData {
	date: string;
	appName: string;
	salesTotal?: number;
	transactionCount?: number;
	lowStockCount?: number;
	shiftsClosedCount?: number;
}

export function formatDailyReportText(data: DailyReportData): string {
	const lines: string[] = [`${data.appName} — Laporan Harian (${data.date})`];
	if (data.salesTotal !== undefined && data.transactionCount !== undefined) {
		const formatted = Math.round(data.salesTotal).toLocaleString("id-ID");
		lines.push(
			`Penjualan: Rp ${formatted} (${data.transactionCount} transaksi)`,
		);
	}
	if (data.lowStockCount !== undefined) {
		lines.push(`Produk hampir habis: ${data.lowStockCount}`);
	}
	if (data.shiftsClosedCount !== undefined) {
		lines.push(`Shift selesai: ${data.shiftsClosedCount}`);
	}
	return lines.join("\n");
}

export function shouldRunAtHour(
	now: Date,
	timezone: string,
	sendHour: number,
): boolean {
	try {
		const parts = new Intl.DateTimeFormat("en-US", {
			timeZone: timezone,
			hour: "numeric",
			hour12: false,
		}).formatToParts(now);
		const hourStr = parts.find((p) => p.type === "hour")?.value;
		const hour = Number(hourStr);
		return Number.isFinite(hour) && hour % 24 === sendHour;
	} catch {
		return now.getUTCHours() === sendHour;
	}
}

export async function sendTelegramMessage(
	botToken: string,
	chatId: string,
	text: string,
	fetchFn: typeof fetch = fetch,
): Promise<void> {
	const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
	const res = await fetchFn(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ chat_id: chatId, text }),
	});
	if (!res.ok) {
		throw new Error(`Telegram API failed with HTTP ${res.status}`);
	}
}

export interface ChannelDispatchResult {
	channel: "email" | "telegram";
	ok: boolean;
	error?: string;
}

export async function dispatchDailyReport(
	senders: Array<{
		channel: "email" | "telegram";
		send: () => Promise<void>;
	}>,
): Promise<ChannelDispatchResult[]> {
	const results: ChannelDispatchResult[] = [];
	for (const s of senders) {
		try {
			await s.send();
			results.push({ channel: s.channel, ok: true });
		} catch (err) {
			results.push({
				channel: s.channel,
				ok: false,
				error: err instanceof Error ? err.message : "send failed",
			});
		}
	}
	return results;
}
