/**
 * Pure, deterministic margin analysis and pricing recommendation helpers (#742).
 */

export interface GrossMarginResult {
	grossProfit: number;
	marginPercent: number;
}

export function calculateGrossMargin(
	price: number,
	costPrice: number,
): GrossMarginResult {
	const safePrice = Number.isFinite(price) ? Math.max(0, price) : 0;
	const safeCost = Number.isFinite(costPrice) ? Math.max(0, costPrice) : 0;
	const grossProfit = Math.round(safePrice - safeCost);
	if (safePrice <= 0) {
		return { grossProfit, marginPercent: 0 };
	}
	const marginPercent = Math.round((grossProfit / safePrice) * 1000) / 10;
	return { grossProfit, marginPercent };
}

export function isLowMargin(
	price: number,
	costPrice: number,
	minMarginPercent = 20,
): boolean {
	if (price <= 0) return false;
	return (
		calculateGrossMargin(price, costPrice).marginPercent < minMarginPercent
	);
}

export function recommendPriceForMargin(
	costPrice: number,
	targetMarginPercent: number,
): number {
	if (
		!Number.isFinite(costPrice) ||
		costPrice <= 0 ||
		!Number.isFinite(targetMarginPercent) ||
		targetMarginPercent < 0 ||
		targetMarginPercent >= 100
	) {
		return 0;
	}
	const raw = costPrice / (1 - targetMarginPercent / 100);
	return Math.ceil(raw / 100) * 100;
}
