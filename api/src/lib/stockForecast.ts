/**
 * Simple, deterministic stock forecasting helpers (#741).
 * Uses average daily sales over a lookback window (windowDays).
 */

export function calculateDailySalesRate(
	soldQty: number,
	windowDays: number,
): number {
	if (soldQty <= 0 || windowDays <= 0) return 0;
	return soldQty / windowDays;
}

export function estimateDaysOfStockLeft(
	currentStock: number,
	soldQty: number,
	windowDays: number,
): number | null {
	if (currentStock <= 0) return 0;
	const dailyRate = calculateDailySalesRate(soldQty, windowDays);
	if (dailyRate <= 0) return null;
	return Math.floor(currentStock / dailyRate);
}

export function suggestRestockQty(
	currentStock: number,
	soldQty: number,
	windowDays: number,
	targetDays = 14,
): number {
	const dailyRate = calculateDailySalesRate(soldQty, windowDays);
	if (dailyRate <= 0 || targetDays <= 0) return 0;
	const needed = Math.ceil(dailyRate * targetDays - Math.max(0, currentStock));
	return Math.max(0, needed);
}

export function isDeadStock(
	currentStock: number,
	soldQty: number,
	minStock = 1,
): boolean {
	return currentStock >= minStock && soldQty <= 0;
}
