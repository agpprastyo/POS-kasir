export interface ShiftAttendanceInput {
	openedAt: string;
	closedAt?: string | null;
}

export function calculateShiftMinutes(shift: ShiftAttendanceInput): number {
	if (!shift.closedAt) return 0;
	const start = Date.parse(shift.openedAt);
	const end = Date.parse(shift.closedAt);
	if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
	return Math.round((end - start) / 60_000);
}

export function summarizeAttendance(shifts: ShiftAttendanceInput[]): {
	shiftCount: number;
	totalMinutes: number;
} {
	let totalMinutes = 0;
	for (const shift of shifts) {
		totalMinutes += calculateShiftMinutes(shift);
	}
	return {
		shiftCount: shifts.length,
		totalMinutes,
	};
}

export function calculateCommission(
	salesTotal: number,
	commissionRatePercent: number,
): number {
	if (salesTotal <= 0 || commissionRatePercent <= 0) return 0;
	return Math.round((salesTotal * commissionRatePercent) / 100);
}

export function calculateTargetAchievement(
	salesTotal: number,
	salesTarget: number,
): number {
	if (salesTarget <= 0 || salesTotal <= 0) return 0;
	return Math.round((salesTotal / salesTarget) * 100);
}
