export interface PromotionQuotaRule {
	usageLimit?: number | null;
	usedCount?: number | null;
}

export interface CartLineWithCategory {
	categoryId?: string | number | null;
	unitPrice: number;
	quantity: number;
}

/**
 * Checks whether a promotion still has remaining usage quota.
 */
export function hasRemainingQuota(rule: PromotionQuotaRule): boolean {
	if (rule.usageLimit == null || rule.usageLimit <= 0) return true;
	return (rule.usedCount ?? 0) < rule.usageLimit;
}

/**
 * Calculates discount scoped to specific product categories.
 */
export function calculateCategoryPromotionDiscount(
	lines: CartLineWithCategory[],
	targetCategoryIds: Array<string | number>,
	discountType: "percentage" | "fixed",
	discountValue: number,
	maxDiscountAmount?: number | null,
): number {
	if (
		discountValue <= 0 ||
		lines.length === 0 ||
		targetCategoryIds.length === 0
	) {
		return 0;
	}

	const allowed = new Set(targetCategoryIds.map(String));
	const eligibleSubtotal = lines
		.filter((l) => l.categoryId != null && allowed.has(String(l.categoryId)))
		.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);

	if (eligibleSubtotal <= 0) return 0;

	const raw =
		discountType === "percentage"
			? (eligibleSubtotal * discountValue) / 100
			: discountValue;
	const capped =
		maxDiscountAmount != null && maxDiscountAmount > 0
			? Math.min(raw, maxDiscountAmount)
			: raw;

	return Math.max(0, Math.min(Math.round(capped), eligibleSubtotal));
}
