export interface CartLineForPromo {
	productId: string;
	unitPrice: number;
	quantity: number;
}

export interface ProductPromoRule {
	discountType: "percentage" | "fixed";
	discountValue: number;
	maxDiscountAmount?: number | null;
	minOrderAmount?: number;
	targetProductIds?: string[] | null;
}

export interface BogoPromoRule {
	buyProductId: string;
	buyQuantity: number;
	freeProductId: string;
	freeQuantity: number;
	maxDiscountAmount?: number | null;
}

function capDiscount(
	raw: number,
	maxBase: number,
	maxDiscountAmount?: number | null,
): number {
	const cappedByRule =
		maxDiscountAmount != null && maxDiscountAmount > 0
			? Math.min(raw, maxDiscountAmount)
			: raw;
	return Math.max(0, Math.min(Math.round(cappedByRule), Math.max(0, maxBase)));
}

/**
 * Calculates discount for either an order-level promotion or a product-scoped
 * promotion (when `targetProductIds` is non-empty).
 */
export function calculateProductPromotionDiscount(
	lines: CartLineForPromo[],
	rule: ProductPromoRule,
): number {
	if (rule.discountValue <= 0 || lines.length === 0) return 0;

	const orderSubtotal = lines.reduce(
		(sum, line) => sum + line.unitPrice * line.quantity,
		0,
	);
	if (rule.minOrderAmount && orderSubtotal < rule.minOrderAmount) return 0;

	const hasTargets =
		Array.isArray(rule.targetProductIds) && rule.targetProductIds.length > 0;
	const targetSet = hasTargets ? new Set(rule.targetProductIds) : null;

	const eligibleSubtotal = targetSet
		? lines
				.filter((line) => targetSet.has(line.productId))
				.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)
		: orderSubtotal;

	if (eligibleSubtotal <= 0) return 0;

	const rawDiscount =
		rule.discountType === "percentage"
			? (eligibleSubtotal * rule.discountValue) / 100
			: rule.discountValue;

	return capDiscount(rawDiscount, eligibleSubtotal, rule.maxDiscountAmount);
}

/**
 * Calculates discount for a BOGO / bundle rule:
 * "Buy `buyQuantity` of `buyProductId`, get `freeQuantity` of `freeProductId` free."
 */
export function calculateBogoDiscount(
	lines: CartLineForPromo[],
	rule: BogoPromoRule,
): number {
	if (rule.buyQuantity <= 0 || rule.freeQuantity <= 0 || lines.length === 0) {
		return 0;
	}

	const buyQtyInCart = lines
		.filter((l) => l.productId === rule.buyProductId)
		.reduce((sum, l) => sum + l.quantity, 0);

	const freeLines = lines.filter((l) => l.productId === rule.freeProductId);
	const freeQtyInCart = freeLines.reduce((sum, l) => sum + l.quantity, 0);
	if (buyQtyInCart <= 0 || freeQtyInCart <= 0) return 0;

	const triggerCount = Math.floor(buyQtyInCart / rule.buyQuantity);
	if (triggerCount <= 0) return 0;

	const eligibleFreeUnits =
		rule.buyProductId === rule.freeProductId
			? Math.floor(buyQtyInCart / (rule.buyQuantity + rule.freeQuantity)) *
				rule.freeQuantity
			: Math.min(freeQtyInCart, triggerCount * rule.freeQuantity);

	if (eligibleFreeUnits <= 0) return 0;

	// Use lowest unit price among matching free lines as conservative valuation.
	const freeUnitPrice = Math.min(...freeLines.map((l) => l.unitPrice));
	const freeSubtotal = freeLines.reduce(
		(sum, l) => sum + l.unitPrice * l.quantity,
		0,
	);
	const rawDiscount = eligibleFreeUnits * freeUnitPrice;

	return capDiscount(rawDiscount, freeSubtotal, rule.maxDiscountAmount);
}
