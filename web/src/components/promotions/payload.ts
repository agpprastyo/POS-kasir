import type { PromotionCreate, PromotionUpdate } from "@lokakas/shared";

/** Form state: the wire field names; `0` in `maxDiscountAmount` / `usageLimit` means no limit. */
export type PromotionForm = {
	name: string;
	description?: string;
	discountType: PromotionCreate["discountType"];
	discountValue: number;
	maxDiscountAmount: number;
	minOrderAmount: number;
	startDate?: string;
	endDate?: string;
	startTime?: string;
	endTime?: string;
	daysOfWeek?: string;
	usageLimit?: number;
	targetProductIds?: string;
	targetCategoryIds?: string;
	buyProductId?: string;
	buyQuantity?: number;
	freeProductId?: string;
	freeQuantity?: number;
	isActive: boolean;
};

/** `POST /promotions` body. The cap is percentage only. */
export const toPromotionPayload = (v: PromotionForm): PromotionCreate => {
	const max = Number(v.maxDiscountAmount) || 0;
	const limit = Number(v.usageLimit) || 0;
	const buyQty = Number(v.buyQuantity) || 0;
	const freeQty = Number(v.freeQuantity) || 0;
	const base: PromotionCreate = {
		name: v.name,
		description: v.description?.trim() || undefined,
		discountType: v.discountType,
		discountValue: Number(v.discountValue),
		maxDiscountAmount:
			v.discountType === "percentage" && max > 0 ? max : undefined,
		minOrderAmount: Number(v.minOrderAmount) || 0,
		isActive: v.isActive,
	};
	if (v.startDate?.trim()) base.startDate = v.startDate.trim();
	if (v.endDate?.trim()) base.endDate = v.endDate.trim();
	if (v.startTime?.trim()) base.startTime = v.startTime.trim();
	if (v.endTime?.trim()) base.endTime = v.endTime.trim();
	if (v.daysOfWeek?.trim()) base.daysOfWeek = v.daysOfWeek.trim();
	if (limit > 0) base.usageLimit = Math.round(limit);
	if (v.targetProductIds?.trim())
		base.targetProductIds = v.targetProductIds.trim();
	if (v.targetCategoryIds?.trim())
		base.targetCategoryIds = v.targetCategoryIds.trim();
	if (v.buyProductId?.trim()) base.buyProductId = v.buyProductId.trim();
	if (buyQty > 0) base.buyQuantity = Math.round(buyQty);
	if (v.freeProductId?.trim()) base.freeProductId = v.freeProductId.trim();
	if (freeQty > 0) base.freeQuantity = Math.round(freeQty);
	return base;
};

/** `PUT /promotions/:id` body: only the fields that differ from `initial`. A cleared cap/limit is `null`. */
export const toPromotionUpdatePayload = (
	v: PromotionForm,
	initial: PromotionForm,
) => {
	const norm = (f: PromotionForm) => {
		const p = toPromotionPayload(f);
		return {
			...p,
			description: p.description ?? "",
			maxDiscountAmount: p.maxDiscountAmount ?? null,
			startDate: p.startDate ?? null,
			endDate: p.endDate ?? null,
			startTime: p.startTime ?? null,
			endTime: p.endTime ?? null,
			daysOfWeek: p.daysOfWeek ?? null,
			usageLimit: p.usageLimit ?? null,
			targetProductIds: p.targetProductIds ?? null,
			targetCategoryIds: p.targetCategoryIds ?? null,
			buyProductId: p.buyProductId ?? null,
			buyQuantity: p.buyQuantity ?? null,
			freeProductId: p.freeProductId ?? null,
			freeQuantity: p.freeQuantity ?? null,
		};
	};
	const next = norm(v);
	const prev = norm(initial);
	const out: Record<string, unknown> = {};
	for (const k of Object.keys(next) as (keyof typeof next)[]) {
		if (next[k] !== prev[k]) out[k] = next[k];
	}
	return out as PromotionUpdate;
};
