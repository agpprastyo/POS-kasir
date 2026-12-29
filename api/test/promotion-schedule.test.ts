import { describe, expect, it } from "vitest";
import {
	computeBuyXGetYDiscount,
	isPromotionActiveNow,
} from "../src/lib/promotionSchedule";

describe("promotionSchedule (#731)", () => {
	it("returns true when schedule is empty or null", () => {
		expect(isPromotionActiveNow(null)).toBe(true);
		expect(isPromotionActiveNow({})).toBe(true);
	});

	it("evaluates day-of-week and time window in Asia/Jakarta", () => {
		// 2026-12-28T07:30:00Z = Monday 14:30 WIB (Asia/Jakarta)
		const now = new Date("2026-12-28T07:30:00Z");
		expect(
			isPromotionActiveNow(
				{ daysOfWeek: [1, 2], startTime: "14:00", endTime: "16:00" },
				now,
				"Asia/Jakarta",
			),
		).toBe(true);
		expect(
			isPromotionActiveNow(
				{ daysOfWeek: [1], startTime: "15:00", endTime: "17:00" },
				now,
				"Asia/Jakarta",
			),
		).toBe(false);
		expect(
			isPromotionActiveNow(
				{ daysOfWeek: [0, 6], startTime: "14:00", endTime: "16:00" },
				now,
				"Asia/Jakarta",
			),
		).toBe(false);
	});

	it("supports overnight happy hour windows", () => {
		// 2026-12-28T16:30:00Z = Monday 23:30 WIB
		const lateNight = new Date("2026-12-28T16:30:00Z");
		expect(
			isPromotionActiveNow(
				{ startTime: "22:00", endTime: "02:00" },
				lateNight,
				"Asia/Jakarta",
			),
		).toBe(true);

		// 2026-12-28T05:00:00Z = Monday 12:00 WIB
		const noon = new Date("2026-12-28T05:00:00Z");
		expect(
			isPromotionActiveNow(
				{ startTime: "22:00", endTime: "02:00" },
				noon,
				"Asia/Jakarta",
			),
		).toBe(false);
	});

	it("computes Buy X Get Y free discount accurately", () => {
		expect(computeBuyXGetYDiscount(20_000, 1, 2, 1)).toBe(0);
		expect(computeBuyXGetYDiscount(20_000, 2, 2, 1)).toBe(0);
		expect(computeBuyXGetYDiscount(20_000, 3, 2, 1)).toBe(20_000);
		expect(computeBuyXGetYDiscount(20_000, 6, 2, 1)).toBe(40_000);
		expect(computeBuyXGetYDiscount(10_000, 0, 1, 1)).toBe(0);
	});
});
