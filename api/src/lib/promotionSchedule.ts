export interface PromotionSchedule {
	/** 0 = Sunday, 1 = Monday, ..., 6 = Saturday. Empty/undefined = every day. */
	daysOfWeek?: number[];
	/** 24-hour format "HH:MM". */
	startTime?: string;
	/** 24-hour format "HH:MM". Supports overnight windows (e.g. "22:00" to "02:00"). */
	endTime?: string;
}

const WEEKDAY_MAP: Record<string, number> = {
	Sun: 0,
	Mon: 1,
	Tue: 2,
	Wed: 3,
	Thu: 4,
	Fri: 5,
	Sat: 6,
};

function parseMinutes(hhmm: string): number | null {
	const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
	if (!match) return null;
	const h = Number(match[1]);
	const m = Number(match[2]);
	if (h < 0 || h > 23 || m < 0 || m > 59) return null;
	return h * 60 + m;
}

export function isPromotionActiveNow(
	schedule: PromotionSchedule | null | undefined,
	now: Date = new Date(),
	timeZone = "Asia/Jakarta",
): boolean {
	if (!schedule) return true;

	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		weekday: "short",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(now);

	const weekdayStr = parts.find((p) => p.type === "weekday")?.value ?? "";
	const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
	const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
	const day = WEEKDAY_MAP[weekdayStr] ?? now.getUTCDay();
	const currentMinutes = hour * 60 + minute;

	if (schedule.daysOfWeek && schedule.daysOfWeek.length > 0) {
		if (!schedule.daysOfWeek.includes(day)) return false;
	}

	if (schedule.startTime && schedule.endTime) {
		const start = parseMinutes(schedule.startTime);
		const end = parseMinutes(schedule.endTime);
		if (start !== null && end !== null) {
			if (start <= end) {
				if (currentMinutes < start || currentMinutes > end) return false;
			} else {
				// Overnight window (e.g. 22:00 - 02:00).
				if (currentMinutes < start && currentMinutes > end) return false;
			}
		}
	}

	return true;
}

export function computeBuyXGetYDiscount(
	unitPrice: number,
	quantity: number,
	buyQty: number,
	freeQty: number,
): number {
	if (unitPrice <= 0 || quantity <= 0 || buyQty <= 0 || freeQty <= 0) {
		return 0;
	}
	const groupSize = buyQty + freeQty;
	const fullGroups = Math.floor(quantity / groupSize);
	const freeItems = fullGroups * freeQty;
	return freeItems * unitPrice;
}
