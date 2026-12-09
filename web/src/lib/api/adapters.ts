// Adapters from Worker API responses (`api/src/routes/*`: flat camelCase arrays
// inside `{ success, message, data }`) to the legacy snake_case, paginated shapes
// the dashboard components still read. The Worker has no server-side
// pagination/search/filter, so those happen here on the client.
import { isAxiosError } from "axios";

export type Pagination = {
	current_page: number;
	per_page: number;
	total_data: number;
	total_page: number;
};

// biome-ignore lint/suspicious/noExplicitAny: Worker rows are untyped on the web side
type Row = Record<string, any>;

/** Body of the Worker envelope `{ success, message, data }`. */
// biome-ignore lint/suspicious/noExplicitAny: single typed-ish entry point for envelope data
export const unwrap = (res: { data?: unknown } | null | undefined): any =>
	(res?.data as { data?: unknown } | undefined)?.data;

const SQLITE_UTC = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

/** Worker stores `datetime('now')` (UTC, no zone): make it parse as UTC, not local. */
export function utc(v: string): string;
export function utc(v: string | null | undefined): string | undefined;
export function utc(v: string | null | undefined) {
	return v && SQLITE_UTC.test(v) ? `${v.replace(" ", "T")}Z` : (v ?? undefined);
}

export const asArray = (v: unknown): Row[] => (Array.isArray(v) ? v : []);

export function paginate<T>(
	items: T[],
	params?: { page?: number; limit?: number },
): { items: T[]; pagination: Pagination } {
	const total = items.length;
	const limit = params?.limit && params.limit > 0 ? params.limit : total || 1;
	const totalPage = Math.max(1, Math.ceil(total / limit));
	const page = Math.min(Math.max(params?.page ?? 1, 1), totalPage);
	return {
		items: items.slice((page - 1) * limit, page * limit),
		pagination: {
			current_page: page,
			per_page: limit,
			total_data: total,
			total_page: totalPage,
		},
	};
}

export const matches = (term: string | undefined, ...fields: unknown[]) => {
	const q = term?.trim().toLowerCase();
	if (!q) return true;
	return fields.some((f) =>
		String(f ?? "")
			.toLowerCase()
			.includes(q),
	);
};

/** Report endpoints missing in the Worker answer 404: render empty, never throw. */
export async function emptyOn404<T>(request: Promise<T>, empty: T): Promise<T> {
	try {
		return await request;
	} catch (e) {
		if (isAxiosError(e) && e.response?.status === 404) return empty;
		throw e;
	}
}

export const toCategory = (c: Row) => ({
	id: c.id,
	name: c.name,
	created_at: utc(c.createdAt),
	updated_at: utc(c.updatedAt),
});

export function toProduct(p: Row, categories: Row[] = [], options?: Row[]) {
	const cat = categories.find((c) => c.id === p.categoryId);
	return {
		id: p.id,
		name: p.name,
		price: p.price,
		stock: p.stock,
		cost_price: p.costPrice,
		image_url: p.imageUrl ?? undefined,
		deleted_at: utc(p.deletedAt),
		created_at: utc(p.createdAt),
		updated_at: utc(p.updatedAt),
		categories: cat ? [{ id: cat.id, name: cat.name }] : [],
		...(options && {
			options: options.map((o) => ({
				id: o.id,
				name: o.name,
				additional_price: o.additionalPrice,
				image_url: o.imageUrl ?? undefined,
			})),
		}),
	};
}

export function toProductList(
	data: unknown,
	categories: Row[],
	params?: {
		page?: number;
		limit?: number;
		search?: string;
		category?: number;
	},
) {
	const filtered = asArray(data).filter(
		(p) =>
			matches(params?.search, p.name) &&
			(!params?.category || p.categoryId === params.category),
	);
	const { items, pagination } = paginate(filtered, params);
	return {
		products: items.map((p) => toProduct(p, categories)),
		pagination,
	};
}

export function toDashboardSummary(
	summary: Row | undefined,
	totalProducts?: number,
) {
	return {
		total_orders: summary?.totalOrders ?? 0,
		total_sales: summary?.totalRevenue ?? 0,
		low_stock_count: summary?.lowStockCount ?? 0,
		total_products: totalProducts,
		unique_cashier: undefined as number | undefined,
	};
}

/** `/reports/sales` returns paid order rows; group them per day for the chart. */
// ponytail: groups by the UTC date prefix (like the UI range, built with toISOString),
// so late-evening local orders may land on the next day; add a tz setting if needed.
export function toSalesReport(data: unknown, start?: string, end?: string) {
	const byDate = new Map<
		string,
		{ order_count: number; total_sales: number }
	>();
	for (const o of asArray(data)) {
		const date = String(o.createdAt ?? "").slice(0, 10);
		if (!date || (start && date < start) || (end && date > end)) continue;
		const cur = byDate.get(date) ?? { order_count: 0, total_sales: 0 };
		cur.order_count += 1;
		cur.total_sales += Number(o.netTotal ?? 0);
		byDate.set(date, cur);
	}
	return [...byDate.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([date, v]) => ({ date, ...v }));
}

/** `/reports/products` returns camelCase rows; components read the snake_case shape. */
export const toProductPerformance = (data: unknown) => ({
	products: asArray((data as Row | undefined)?.products).map((p) => ({
		product_id: p.productId,
		product_name: p.productName,
		total_quantity: p.totalQuantity,
		total_revenue: p.totalRevenue,
	})),
});

export const toPaymentMethodPerformance = (data: unknown) =>
	asArray(data).map((p) => ({
		payment_method_id: p.paymentMethodId,
		payment_method_name: p.paymentMethodName,
		order_count: p.orderCount,
		total_sales: p.totalSales,
	}));

export const toCashierPerformance = (data: unknown) =>
	asArray(data).map((c) => ({
		user_id: c.userId,
		username: c.username,
		order_count: c.orderCount,
		total_sales: c.totalSales,
	}));

export const toCancellationReport = (data: unknown) =>
	asArray(data).map((c) => ({
		reason_id: c.reasonId,
		reason: c.reason,
		cancelled_orders: c.cancelledOrders,
	}));

/** `/reports/profit-summary` returns totals plus a per-day `series`; the chart reads one row per day. */
export const toProfitSummary = (data: unknown) =>
	asArray((data as Row | undefined)?.series).map((d) => ({
		date: d.date,
		order_count: d.orderCount,
		total_revenue: d.totalRevenue,
		total_cogs: d.totalCogs,
		gross_profit: d.grossProfit,
	}));

export const toProductProfit = (data: unknown) => ({
	products: asArray((data as Row | undefined)?.products).map((p) => ({
		product_id: p.productId,
		product_name: p.productName,
		total_sold: p.totalSold,
		total_revenue: p.totalRevenue,
		total_cogs: p.totalCogs,
		gross_profit: p.grossProfit,
	})),
});

export const toPromotionsReport = (data: unknown) =>
	asArray(data).map((p) => ({
		promotion_id: p.promotionId,
		name: p.name,
		discount_type:
			p.discountType === "fixed"
				? "fixed_amount"
				: (p.discountType ?? undefined),
		discount_value: p.discountValue ?? undefined,
		usage_count: p.usageCount,
		total_discount: p.totalDiscount,
	}));

export const toShiftSummary = (data: unknown) =>
	asArray(data).map((s) => ({
		shift_id: s.shiftId,
		cashier_name: s.cashierName,
		status: s.status,
		start_time: utc(s.startTime),
		end_time: utc(s.endTime),
		start_cash: s.startingCash,
		expected_cash_end: s.expectedCash ?? undefined,
		actual_cash_end: s.endingCash ?? undefined,
		cash_difference: s.cashDifference ?? undefined,
		order_count: s.orderCount,
		total_sales: s.totalSales,
	}));

export const toLowStock = (data: unknown) =>
	asArray(data).map((p) => ({
		product_id: p.id,
		product_name: p.name,
		stock: p.stock,
	}));

export function toOrderList(
	data: unknown,
	params?: {
		page?: number;
		limit?: number;
		statuses?: string[];
		userId?: string;
	},
) {
	const filtered = asArray(data).filter(
		(o) =>
			(!params?.statuses?.length || params.statuses.includes(o.status)) &&
			(!params?.userId || o.userId === params.userId),
	);
	const { items, pagination } = paginate(filtered, params);
	return {
		orders: items.map((o) => ({
			id: o.id,
			queue_number: o.orderNumber,
			user_id: o.userId ?? undefined,
			type: o.type,
			status: o.status,
			is_paid: o.status === "paid",
			net_total: o.netTotal,
			created_at: utc(o.createdAt),
			items: asArray(o.items).map((i) => ({
				product_name: i.productName,
				quantity: i.quantity,
				price: i.priceAtSale,
			})),
		})),
		pagination,
	};
}

/** Worker order row (create / detail / pay) -> shape the checkout components read. */
export const toOrderDetail = (o: Row) => ({
	id: o.id,
	queue_number: o.orderNumber,
	user_id: o.userId ?? undefined,
	customer_id: o.customerId ?? undefined,
	type: o.type,
	status: o.status,
	is_paid: o.status === "paid",
	gross_total: o.grossTotal ?? 0,
	discount_amount: o.discountAmount ?? 0,
	net_total: o.netTotal ?? 0,
	applied_promotion_id: o.appliedPromotionId ?? undefined,
	payment_method_id: o.paymentMethodId ?? undefined,
	cash_received: o.cashReceived ?? undefined,
	change_due: o.changeDue ?? undefined,
	created_at: utc(o.createdAt),
	items: asArray(o.items).map((i) => ({
		id: i.id,
		product_id: i.productId,
		product_name: i.productName,
		quantity: i.quantity,
		price: i.priceAtSale,
		subtotal: i.subtotal,
		net_subtotal: i.netSubtotal,
	})),
});

export type OrderDetail = ReturnType<typeof toOrderDetail>;
export type CreateOrderPayload = ReturnType<typeof toCreateOrderPayload>;
export type PayManualPayload = ReturnType<typeof toPayManualPayload>;

/** Worker `createOrderSchema` body. The UI order type `takeaway` is `take_away` there. */
export function toCreateOrderPayload(
	cart: {
		product: { id?: string };
		variant?: { id?: string };
		quantity: number;
	}[],
	type: string,
	customerId?: string | null,
) {
	return {
		type: type === "takeaway" ? "take_away" : type,
		customerId: customerId || undefined,
		items: cart.map((i) => ({
			productId: i.product.id as string,
			quantity: i.quantity,
			optionIds: i.variant?.id ? [i.variant.id] : undefined,
		})),
	};
}

/** Worker `payManualSchema` body. */
export const toPayManualPayload = (
	paymentMethodId: number,
	cashReceived: number,
) => ({ paymentMethodId, cashReceived });

export type ProductPayload = ReturnType<typeof toProductPayload>;

/** Worker `createProductSchema` body (also used, partial, by PATCH). */
export const toProductPayload = (v: {
	name: string;
	categoryIds: number[];
	price: number;
	costPrice: number;
	stock: number;
}) => ({
	name: v.name,
	categoryId: v.categoryIds[0],
	price: Number(v.price),
	costPrice: Number(v.costPrice),
	stock: Number(v.stock),
});

export type PromotionPayload = ReturnType<typeof toPromotionPayload>;

type PromotionForm = {
	name: string;
	description?: string;
	discount_type: string;
	discount_value: number;
	max_discount_amount?: number;
	min_order_amount?: number;
	is_active: boolean;
};

/**
 * Worker `promoSchema` body. The UI discount type `fixed_amount` is `fixed` there;
 * `maxDiscountAmount` is percentage only and `0` means no cap.
 */
export const toPromotionPayload = (v: PromotionForm) => {
	const percentage = v.discount_type !== "fixed_amount";
	const max = Number(v.max_discount_amount) || 0;
	return {
		name: v.name,
		description: v.description?.trim() || undefined,
		discountType: percentage ? ("percentage" as const) : ("fixed" as const),
		discountValue: Number(v.discount_value),
		maxDiscountAmount: percentage && max > 0 ? max : undefined,
		minOrderAmount: Number(v.min_order_amount) || 0,
		isActive: v.is_active,
	};
};

export type PromotionUpdatePayload = Partial<
	Omit<PromotionPayload, "maxDiscountAmount"> & {
		maxDiscountAmount: number | null;
	}
>;

/** Worker `promoUpdateSchema` body: only the fields that differ from `initial`. A cleared cap is `null`. */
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
		};
	};
	const next = norm(v);
	const prev = norm(initial);
	const out: Record<string, unknown> = {};
	for (const k of Object.keys(next) as (keyof typeof next)[]) {
		if (next[k] !== prev[k]) out[k] = next[k];
	}
	return out as PromotionUpdatePayload;
};

export const toCustomer = (c: Row) => ({
	id: c.id,
	name: c.name,
	phone: c.phone ?? undefined,
	email: c.email ?? undefined,
	address: c.address ?? undefined,
	created_at: utc(c.createdAt),
	updated_at: utc(c.updatedAt),
});

export function toCustomerList(
	data: unknown,
	params?: { page?: number; limit?: number; search?: string },
) {
	const filtered = asArray(data).filter((c) =>
		matches(params?.search, c.name, c.phone, c.email),
	);
	const { items, pagination } = paginate(filtered, params);
	return { customers: items.map(toCustomer), pagination };
}

export const toPromotion = (p: Row) => ({
	id: p.id,
	name: p.name,
	description: p.description ?? undefined,
	discount_type:
		p.discountType === "fixed"
			? ("fixed_amount" as const)
			: ("percentage" as const),
	discount_value: p.discountValue,
	max_discount_amount: p.maxDiscountAmount ?? undefined,
	min_order_amount: p.minOrderAmount ?? 0,
	is_active: !!p.isActive,
	created_at: utc(p.createdAt),
	updated_at: utc(p.updatedAt),
	deleted_at: utc(p.deletedAt),
});

export function toPromotionList(
	data: unknown,
	params?: { page?: number; limit?: number },
) {
	const { items, pagination } = paginate(asArray(data), params);
	return { promotions: items.map(toPromotion), pagination };
}

export const toUser = (u: Row) => ({
	id: u.id,
	username: u.name,
	email: u.email,
	role: u.role,
	avatar: u.image ?? undefined,
	is_active: !!u.isActive,
	created_at: utc(u.createdAt),
});

export function toUserList(
	data: unknown,
	params?: {
		page?: number;
		limit?: number;
		search?: string;
		role?: string;
		status?: string;
	},
) {
	const filtered = asArray(data).filter(
		(u) =>
			matches(params?.search, u.name, u.email) &&
			(!params?.role || u.role === params.role) &&
			(params?.status === "active"
				? u.isActive
				: params?.status === "deleted"
					? !u.isActive
					: true),
	);
	const { items, pagination } = paginate(filtered, params);
	return { users: items.map(toUser), pagination };
}

/**
 * `stock_history` has no type column; checkout is the only writer today and it
 * writes `Order <number>`. Anything else is a manual adjustment: gain = restock,
 * otherwise correction. Never empty.
 * ponytail: return/damage need a writer that tags them (migration) before they can be derived.
 */
export const stockChangeType = (reason: unknown, amount: unknown) =>
	typeof reason === "string" && /^Order\s/.test(reason)
		? "sale"
		: typeof amount === "number" && amount > 0
			? "restock"
			: "correction";

export function toStockHistory(
	data: unknown,
	params?: { page?: number; limit?: number },
) {
	const { items, pagination } = paginate(asArray(data), params);
	return {
		history: items.map((h) => ({
			id: h.id,
			product_id: h.productId,
			change_amount: h.changeAmount,
			change_type: stockChangeType(h.reason, h.changeAmount),
			previous_stock: h.previousStock,
			current_stock: h.newStock,
			note: h.reason,
			created_by: h.userId ?? undefined,
			created_at: utc(h.createdAt),
		})),
		pagination,
	};
}

/** `details` is stored as a JSON string; a failed parse is shown as stored. */
const parseDetails = (d: unknown) => {
	if (typeof d !== "string") return d ?? undefined;
	try {
		return JSON.parse(d);
	} catch {
		return d;
	}
};

export const toActivityLog = (l: Row) => ({
	id: l.id,
	user_id: l.userId ?? undefined,
	user_name: l.userName ?? undefined,
	action_type: l.actionType,
	entity_type: l.entityType,
	entity_id: l.entityId,
	details: parseDetails(l.details),
	created_at: utc(l.createdAt),
});

/** Page search params -> `GET /activity-logs` query (server paging and filters). */
export const toActivityLogParams = (p: {
	page: number;
	limit: number;
	start_date?: string;
	end_date?: string;
	user_id?: string;
	entity_type?: string;
	action_type?: string;
}) => ({
	page: p.page,
	limit: p.limit,
	actionType: p.action_type || undefined,
	entityType: p.entity_type || undefined,
	userId: p.user_id || undefined,
	from: p.start_date || undefined,
	to: p.end_date || undefined,
});

/** `body` is the whole response envelope: rows in `data`, paging meta next to it. */
export function toActivityLogList(body: unknown, params?: { search?: string }) {
	const b = (body ?? {}) as Row;
	const total = Number(b.total) || 0;
	const limit = Number(b.limit) > 0 ? Number(b.limit) : 1;
	// ponytail: `search` only narrows the loaded page; the server has no text search. Add it there when needed.
	const rows = asArray(b.data).filter((l) =>
		matches(
			params?.search,
			l.userName,
			l.actionType,
			l.entityType,
			l.entityId,
			l.details,
		),
	);
	return {
		logs: rows.map(toActivityLog),
		page: Number(b.page) || 1,
		limit,
		total_items: total,
		total_pages: Math.max(1, Math.ceil(total / limit)),
	};
}
