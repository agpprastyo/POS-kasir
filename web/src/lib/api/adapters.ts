// Adapters from Worker API responses (`api/src/routes/*`: flat camelCase arrays
// inside `{ success, message, data }`) to the legacy snake_case, paginated shapes
// the dashboard components still read. The Worker has no server-side
// pagination/search/filter, so those happen here on the client.
import type {
	CancellationReport,
	CashierDetail,
	CashierPerformance,
	Category,
	Customer,
	DashboardSummary,
	Order,
	OrderCreate,
	OrderItem,
	OrderType,
	PayManual,
	PaymentMethodPerformance,
	Product,
	ProductCreate,
	ProductOption,
	ProductPerformance,
	ProductProfit,
	ProfitDay,
	PromotionUsage,
	ShiftSummary,
	StockHistory,
	User,
} from "@lokakas/shared";
import { HttpError } from "./http";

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

/** Worker order row as the adapters tolerate it: list rows carry no `items`, fields may be missing. */
type OrderRow = Partial<Omit<Order, "id">> & {
	id?: string;
	taxAmount?: number | null;
	serviceChargeAmount?: number | null;
	items?: Partial<OrderItem>[];
};
const asOrders = (v: unknown) => asArray(v) as OrderRow[];

/** Worker rows as the adapters tolerate them: fields may be missing. */
type CategoryRow = Partial<Category>;
type ProductRow = Partial<Product>;
type StockHistoryRow = Partial<StockHistory>;
type CustomerRow = Partial<Customer>;
type UserRow = Partial<User>;
type DashboardSummaryRow = Partial<DashboardSummary>;
type ProductPerformanceRow = Partial<ProductPerformance>;
type PaymentMethodPerformanceRow = Partial<PaymentMethodPerformance>;
type CashierPerformanceRow = Partial<CashierPerformance>;
type CancellationReportRow = Partial<CancellationReport>;
type ProfitDayRow = Partial<ProfitDay>;
type ProductProfitRow = Partial<ProductProfit>;
type PromotionUsageRow = Partial<PromotionUsage>;
type ShiftSummaryRow = Partial<ShiftSummary>;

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
		if (e instanceof HttpError && e.response?.status === 404) return empty;
		throw e;
	}
}

export type CategoryView = ReturnType<typeof toCategory>;

export const toCategory = (c: CategoryRow) => ({
	id: c.id,
	name: c.name,
	description: c.description ?? null,
	created_at: utc(c.createdAt),
	updated_at: utc(c.updatedAt),
});

export function toProduct(
	p: ProductRow,
	categories: CategoryRow[] = [],
	options?: Partial<ProductOption>[],
) {
	const cat = categories.find((c) => c.id === p.categoryId);
	return {
		id: p.id,
		name: p.name,
		price: p.price,
		stock: p.stock,
		cost_price: p.costPrice,
		image_url: p.imageUrl ?? undefined,
		barcode: p.barcode ?? undefined,
		sku: p.sku ?? undefined,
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

export type ProductView = ReturnType<typeof toProduct>;

export function toProductList(
	data: unknown,
	categories: CategoryRow[],
	params?: {
		page?: number;
		limit?: number;
		search?: string;
		category?: number;
	},
) {
	const filtered = (asArray(data) as ProductRow[]).filter(
		(p) =>
			matches(params?.search, p.name, p.barcode, p.sku) &&
			(!params?.category || p.categoryId === params.category),
	);
	const { items, pagination } = paginate(filtered, params);
	return {
		products: items.map((p) => toProduct(p, categories)),
		pagination,
	};
}

export function toDashboardSummary(
	summary: DashboardSummaryRow | undefined,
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
	products: (
		asArray(
			(data as { products?: unknown } | undefined)?.products,
		) as ProductPerformanceRow[]
	).map((p) => ({
		product_id: p.productId,
		product_name: p.productName,
		total_quantity: p.totalQuantity,
		total_revenue: p.totalRevenue,
	})),
});

export const toPaymentMethodPerformance = (data: unknown) =>
	(asArray(data) as PaymentMethodPerformanceRow[]).map((p) => ({
		payment_method_id: p.paymentMethodId,
		payment_method_name: p.paymentMethodName,
		order_count: p.orderCount,
		total_sales: p.totalSales,
	}));

export const toCashierPerformance = (data: unknown) =>
	(asArray(data) as CashierPerformanceRow[]).map((c) => ({
		user_id: c.userId,
		username: c.username,
		order_count: c.orderCount,
		total_sales: c.totalSales,
		average_order_value: c.averageOrderValue ?? 0,
		cancelled_count: c.cancelledCount ?? 0,
		cancelled_percent: c.cancelledPercent ?? 0,
		refunded_count: c.refundedCount ?? 0,
		refunded_percent: c.refundedPercent ?? 0,
		total_discount: c.totalDiscount ?? 0,
		cash_difference: c.cashDifference ?? null,
	}));

export const toCancellationReport = (data: unknown) =>
	(asArray(data) as CancellationReportRow[]).map((c) => ({
		reason_id: c.reasonId,
		reason: c.reason,
		cancelled_orders: c.cancelledOrders,
	}));

/** `/reports/profit-summary` returns totals plus a per-day `series`; the chart reads one row per day. */
export const toProfitSummary = (data: unknown) =>
	(
		asArray(
			(data as { series?: unknown } | undefined)?.series,
		) as ProfitDayRow[]
	).map((d) => ({
		date: d.date,
		order_count: d.orderCount,
		total_revenue: d.totalRevenue,
		total_cogs: d.totalCogs,
		gross_profit: d.grossProfit,
	}));

export const toProductProfit = (data: unknown) => ({
	products: (
		asArray(
			(data as { products?: unknown } | undefined)?.products,
		) as ProductProfitRow[]
	).map((p) => ({
		product_id: p.productId,
		product_name: p.productName,
		total_sold: p.totalSold,
		total_revenue: p.totalRevenue,
		total_cogs: p.totalCogs,
		gross_profit: p.grossProfit,
	})),
});

export const toPromotionsReport = (data: unknown) =>
	(asArray(data) as PromotionUsageRow[]).map((p) => ({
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
	(asArray(data) as ShiftSummaryRow[]).map((s) => ({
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

export const toCashierDetail = (data: unknown) => {
	const d = data as Partial<CashierDetail> | undefined;
	return {
		user_id: d?.userId,
		username: d?.username,
		daily: (d?.daily ?? []).map((row) => ({
			date: row.date,
			order_count: row.orderCount ?? 0,
			total_sales: row.totalSales ?? 0,
		})),
		hourly: (d?.hourly ?? []).map((row) => ({
			hour: row.hour ?? 0,
			label: `${String(row.hour ?? 0).padStart(2, "0")}:00`,
			order_count: row.orderCount ?? 0,
			total_sales: row.totalSales ?? 0,
		})),
		shifts: toShiftSummary(d?.shifts),
	};
};

export type CashierDetailView = ReturnType<typeof toCashierDetail>;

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
	const filtered = asOrders(data).filter(
		(o) =>
			(!params?.statuses?.length ||
				(!!o.status && params.statuses.includes(o.status))) &&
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
			items: (o.items ?? []).map((i) => ({
				product_name: i.productName,
				quantity: i.quantity,
				price: i.priceAtSale,
				note: i.note ?? null,
			})),
		})),
		pagination,
	};
}

/** Worker order row (create / detail / pay) -> shape the checkout components read. */
export const toOrderDetail = (o: OrderRow) => ({
	id: o.id,
	queue_number: o.orderNumber,
	user_id: o.userId ?? undefined,
	customer_id: o.customerId ?? undefined,
	type: o.type,
	status: o.status,
	is_paid: o.status === "paid",
	gross_total: o.grossTotal ?? 0,
	discount_amount: o.discountAmount ?? 0,
	tax_amount: o.taxAmount ?? 0,
	service_charge_amount: o.serviceChargeAmount ?? 0,
	net_total: o.netTotal ?? 0,
	applied_promotion_id: o.appliedPromotionId ?? undefined,
	payment_method_id: o.paymentMethodId ?? undefined,
	cash_received: o.cashReceived ?? undefined,
	change_due: o.changeDue ?? undefined,
	created_at: utc(o.createdAt),
	items: asArray(o.items).map((i: Partial<OrderItem>) => ({
		id: i.id,
		product_id: i.productId,
		product_name: i.productName,
		quantity: i.quantity,
		price: i.priceAtSale,
		subtotal: i.subtotal,
		net_subtotal: i.netSubtotal,
		note: i.note ?? null,
	})),
});

export type OrderDetail = ReturnType<typeof toOrderDetail>;

/** Shared `orderCreate` body. The UI order type `takeaway` is `take_away` there. */
export function toCreateOrderPayload(
	cart: {
		product: { id?: string };
		variant?: { id?: string };
		quantity: number;
		note?: string;
	}[],
	type: OrderType | "takeaway",
	customerId?: string | null,
): OrderCreate {
	return {
		type: type === "takeaway" ? "take_away" : type,
		customerId: customerId || undefined,
		items: cart.map((i) => ({
			productId: i.product.id as string,
			quantity: i.quantity,
			optionIds: i.variant?.id ? [i.variant.id] : undefined,
			note: i.note?.trim() || undefined,
		})),
	};
}

/** Shared `payManual` body. */
export const toPayManualPayload = (
	paymentMethodId: number,
	cashReceived: number,
): PayManual => ({ paymentMethodId, cashReceived });

/** Shared `productCreate` body (also used, partial, by PATCH). */
export const toProductPayload = (
	v: {
		name: string;
		categoryIds: number[];
		price: number;
		costPrice: number;
		stock: number;
		barcode?: string | null;
		sku?: string | null;
	},
	// Edit: the saved codes. Create: omit. A code is sent only when it changed (`null` clears it).
	prev?: { barcode?: string | null; sku?: string | null },
): ProductCreate => {
	const payload: ProductCreate = {
		name: v.name,
		categoryId: v.categoryIds[0],
		price: Number(v.price),
		costPrice: Number(v.costPrice),
		stock: Number(v.stock),
	};
	for (const k of ["barcode", "sku"] as const) {
		const next = v[k]?.trim() || null;
		if (prev ? next !== (prev[k] || null) : next) payload[k] = next;
	}
	return payload;
};

export type CustomerView = ReturnType<typeof toCustomer>;

export const toCustomer = (c: CustomerRow) => ({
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
	const filtered = (asArray(data) as CustomerRow[]).filter((c) =>
		matches(params?.search, c.name, c.phone, c.email),
	);
	const { items, pagination } = paginate(filtered, params);
	return { customers: items.map(toCustomer), pagination };
}

export type UserView = ReturnType<typeof toUser>;

export const toUser = (u: UserRow) => ({
	id: u.id,
	username: u.name,
	email: u.email,
	role: u.role,
	roleId: u.roleId,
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
	const filtered = (asArray(data) as UserRow[]).filter(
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

export type StockHistoryView = ReturnType<
	typeof toStockHistory
>["history"][number];

export function toStockHistory(
	data: unknown,
	params?: { page?: number; limit?: number },
) {
	const { items, pagination } = paginate(
		asArray(data) as StockHistoryRow[],
		params,
	);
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
