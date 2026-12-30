import { describe, expect, it } from "vitest";
import {
	calculateCommission,
	calculateShiftMinutes,
	calculateTargetAchievement,
	summarizeAttendance,
} from "../src/lib/employeeMetrics";

describe("employeeMetrics", () => {
	it("calculates shift duration in minutes", () => {
		expect(
			calculateShiftMinutes({
				openedAt: "2026-12-30T08:00:00Z",
				closedAt: "2026-12-30T16:30:00Z",
			}),
		).toBe(510);
		expect(
			calculateShiftMinutes({
				openedAt: "2026-12-30T08:00:00Z",
				closedAt: null,
			}),
		).toBe(0);
	});

	it("summarizes attendance across shifts", () => {
		expect(
			summarizeAttendance([
				{
					openedAt: "2026-12-29T08:00:00Z",
					closedAt: "2026-12-29T12:00:00Z",
				},
				{
					openedAt: "2026-12-30T08:00:00Z",
					closedAt: "2026-12-30T14:00:00Z",
				},
			]),
		).toEqual({ shiftCount: 2, totalMinutes: 600 });
	});

	it("calculates commission safely", () => {
		expect(calculateCommission(1_000_000, 2.5)).toBe(25_000);
		expect(calculateCommission(0, 5)).toBe(0);
		expect(calculateCommission(500_000, 0)).toBe(0);
	});

	it("calculates target achievement percentage", () => {
		expect(calculateTargetAchievement(750_000, 1_000_000)).toBe(75);
		expect(calculateTargetAchievement(1_200_000, 1_000_000)).toBe(120);
		expect(calculateTargetAchievement(500_000, 0)).toBe(0);
	});
});
