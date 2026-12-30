import {
	type CancellationReport,
	type CashierDetail,
	type CashierPerformance,
	type DashboardSummary,
	type Order,
	type PaymentMethodPerformance,
	type Product,
	type ProductPerformanceReport,
	type ProductProfitReport,
	type ProfitSummary,
	type PromotionUsage,
	reportDateRange,
	type ShiftSummary,
} from "@lokakas/shared";
import {
	and,
	count,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	isNull,
	lt,
	lte,
	max,
	sql,
	sum,
} from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { schema } from "../db";
import { buildCsv } from "../lib/csv";
import { byRowid, createWorkspaceDb } from "../lib/db";
import {
	calculateCommission,
	calculateTargetAchievement,
	summarizeAttendance,
} from "../lib/employeeMetrics";
import {
	calculateGrossMargin,
	isLowMargin,
	recommendPriceForMargin,
} from "../lib/marginAnalysis";
import { fail, ok } from "../lib/response";
import {
	calculateDailySalesRate,
	estimateDaysOfStockLeft,
	isDeadStock,
	suggestRestockQty,
} from "../lib/stockForecast";
import {
	hasPermission,
	requireAuth,
	requirePermission,
} from "../middleware/auth";
import type { AppEnv } from "../types";

export const reportRoutes = new Hono<AppEnv>();

reportRoutes.use("*", requireAuth);

// Store timezone is fixed Asia/Jakarta (UTC+7, no DST); created_at is stored as UTC.
// ponytail: hardcoded offset; add a store timezone setting if other zones are needed.
const JAKARTA_OFFSET_MS = 7 * 3_600_000;
const sqliteUtc = (ms: number) =>
	new Date(ms).toISOString().slice(0, 19).replace("T", " ");

/** Half-open UTC range [start, end) covering Jakarta days startDate..endDate. */
function jakartaRange(startDate: string, endDate: string) {
	const start = Date.parse(`${startDate}T00:00:00Z`) - JAKARTA_OFFSET_MS;
	const end =
		Date.parse(`${endDate}T00:00:00Z`) + 86_400_000 - JAKARTA_OFFSET_MS;
	return { start: sqliteUtc(start), end: sqliteUtc(end) };
}

// Offline orders count on the day of sale (client_created_at), not the sync day.
const orderTime = sql`coalesce(${schema.orders.clientCreatedAt}, ${schema.orders.createdAt})`;

const paidInRange = (start: string, end: string) =>
	and(
		eq(schema.orders.status, "paid"),
		gte(orderTime, start),
		lt(orderTime, end),
	);

// Registered before the report.view guard below: a user without report.view may read only their
// own row (the cashier case). The scope comes from the session user, never from the query.
// Do not move this below `requirePermission("report.view")`.
// ponytail: row shows paid sales/discount; cancel/refund % is of finalized orders (paid + cancelled
// + refunded, by orderTime). cashDifference sums closed shifts started in range, null if none;
// a cashier with closed shifts but no finalized orders gets a zero-order row (#337), so the
// cash difference is not lost.
reportRoutes.get(
	"/cashier-performance",
	requirePermission("pos.use", "report.view"),
	async (c) => {
		const parsed = reportDateRange.safeParse(c.req.query());
		if (!parsed.success)
			return fail(c, "Invalid date range", 400, parsed.error.issues);
		const { start, end } = jakartaRange(
			parsed.data.startDate,
			parsed.data.endDate,
		);
		const me = c.get("user");
		const ownOnly = !hasPermission(me, "report.view");
		const db = createWorkspaceDb(c);
		const o = schema.orders;
		const countOf = (status: string) =>
			sql<number>`coalesce(sum(case when ${o.status} = ${status} then 1 else 0 end), 0)`;
		const paidSum = (col: typeof o.netTotal | typeof o.discountAmount) =>
			sql<number>`coalesce(sum(case when ${o.status} = 'paid' then ${col} else 0 end), 0)`;
		const sales = paidSum(o.netTotal);
		const rows = await db
			.select({
				userId: o.userId,
				username: max(schema.user.name),
				orderCount: countOf("paid"),
				cancelledCount: countOf("cancelled"),
				refundedCount: countOf("refunded"),
				totalSales: sales,
				totalDiscount: paidSum(o.discountAmount),
			})
			.from(o)
			.leftJoin(schema.user, eq(schema.user.id, o.userId))
			.where(
				and(
					inArray(o.status, ["paid", "cancelled", "refunded"]),
					gte(orderTime, start),
					lt(orderTime, end),
					ownOnly ? eq(o.userId, me.id) : undefined,
				),
			)
			.groupBy(o.userId)
			.orderBy(desc(sales), o.userId);
		const s = schema.shifts;
		const diffs = await db
			.select({
				userId: s.userId,
				username: max(schema.user.name),
				diff: sql<number>`sum(${s.endingCash} - ${s.expectedCash})`,
			})
			.from(s)
			.leftJoin(schema.user, eq(schema.user.id, s.userId))
			.where(
				and(
					eq(s.status, "closed"),
					isNotNull(s.endingCash),
					isNotNull(s.expectedCash),
					gte(s.startTime, start),
					lt(s.startTime, end),
					ownOnly ? eq(s.userId, me.id) : undefined,
				),
			)
			.groupBy(s.userId);
		const diffByUser = new Map(diffs.map((d) => [d.userId, Number(d.diff)]));
		const pct = (n: number, total: number) =>
			total ? Math.round((n / total) * 1000) / 10 : 0;
		const report: CashierPerformance[] = rows.map((r) => {
			const orderCount = Number(r.orderCount);
			const cancelledCount = Number(r.cancelledCount);
			const refundedCount = Number(r.refundedCount);
			const finalized = orderCount + cancelledCount + refundedCount;
			const totalSales = Number(r.totalSales);
			return {
				userId: r.userId,
				// NULL cashier: order has no user_id (e.g. paid via webhook-only path)
				username: r.username ?? "Tidak tercatat",
				orderCount,
				totalSales,
				averageOrderValue: orderCount ? Math.round(totalSales / orderCount) : 0,
				cancelledCount,
				cancelledPercent: pct(cancelledCount, finalized),
				refundedCount,
				refundedPercent: pct(refundedCount, finalized),
				totalDiscount: Number(r.totalDiscount),
				cashDifference: r.userId ? (diffByUser.get(r.userId) ?? null) : null,
			};
		});
		// Shift-only cashiers (#337): closed shift in range but no finalized orders -> zero-order row,
		// otherwise their cashDifference would silently disappear. Appended last (totalSales 0).
		for (const d of diffs) {
			if (report.some((r) => r.userId === d.userId)) continue;
			report.push({
				userId: d.userId,
				username: d.username ?? "Tidak tercatat",
				orderCount: 0,
				totalSales: 0,
				averageOrderValue: 0,
				cancelledCount: 0,
				cancelledPercent: 0,
				refundedCount: 0,
				refundedPercent: 0,
				totalDiscount: 0,
				cashDifference: Number(d.diff),
			});
		}
		return ok(c, report);
	},
);

// Per-cashier detail (#259): daily trend + busiest hours (paid orders, by orderTime) and the
// cashier's shifts started in range. Registered before the manager guard like cashier-performance:
// a cashier may read only their own detail (session id vs path), admin/manager any cashier.
// ponytail: daily/hourly are dense (empty days/hours = 0), same pattern as profit-summary series.
reportRoutes.get(
	"/cashier-performance/:userId",
	requirePermission("pos.use", "report.view"),
	async (c) => {
		const parsed = reportDateRange.safeParse(c.req.query());
		if (!parsed.success)
			return fail(c, "Invalid date range", 400, parsed.error.issues);
		const me = c.get("user");
		const targetId = c.req.param("userId");
		if (!hasPermission(me, "report.view") && targetId !== me.id)
			return fail(c, "Forbidden: cashier can only view their own detail", 403);
		const { startDate, endDate } = parsed.data;
		const { start, end } = jakartaRange(startDate, endDate);
		const db = createWorkspaceDb(c);
		const o = schema.orders;
		const [target] = await db
			.select({ id: schema.user.id, username: schema.user.name })
			.from(schema.user)
			.where(eq(schema.user.id, targetId))
			.limit(1);
		if (!target) return fail(c, "Cashier not found", 404);
		const mine = and(paidInRange(start, end), eq(o.userId, targetId));
		const day = sql<string>`date(${orderTime}, '+7 hours')`;
		const hour = sql<number>`cast(strftime('%H', ${orderTime}, '+7 hours') as integer)`;
		const s = schema.shifts;
		const [dailyRows, hourlyRows, shiftRows] = await Promise.all([
			db
				.select({
					date: day,
					orderCount: count(),
					totalSales: sum(o.netTotal),
				})
				.from(o)
				.where(mine)
				.groupBy(day),
			db
				.select({
					hour,
					orderCount: count(),
					totalSales: sum(o.netTotal),
				})
				.from(o)
				.where(mine)
				.groupBy(hour),
			db
				.select({
					shiftId: s.id,
					cashierName: max(schema.user.name),
					status: s.status,
					startTime: s.startTime,
					endTime: s.endTime,
					startingCash: s.startingCash,
					endingCash: s.endingCash,
					expectedCash: s.expectedCash,
					orderCount: count(o.id),
					totalSales: sum(o.netTotal),
				})
				.from(s)
				.leftJoin(schema.user, eq(schema.user.id, s.userId))
				.leftJoin(o, and(eq(o.shiftId, s.id), eq(o.status, "paid")))
				.where(
					and(
						eq(s.userId, targetId),
						gte(s.startTime, start),
						lt(s.startTime, end),
					),
				)
				.groupBy(s.id)
				.orderBy(desc(s.startTime), s.id),
		]);
		const dailyByDay = new Map(dailyRows.map((r) => [r.date, r]));
		const daily: CashierDetail["daily"] = [];
		for (
			let t = Date.parse(`${startDate}T00:00:00Z`);
			t <= Date.parse(`${endDate}T00:00:00Z`);
			t += 86_400_000
		) {
			const date = new Date(t).toISOString().slice(0, 10);
			daily.push({
				date,
				orderCount: dailyByDay.get(date)?.orderCount ?? 0,
				totalSales: Number(dailyByDay.get(date)?.totalSales ?? 0),
			});
		}
		const hourlyByHour = new Map(hourlyRows.map((r) => [r.hour, r]));
		const hourly: CashierDetail["hourly"] = Array.from(
			{ length: 24 },
			(_, h) => ({
				hour: h,
				orderCount: hourlyByHour.get(h)?.orderCount ?? 0,
				totalSales: Number(hourlyByHour.get(h)?.totalSales ?? 0),
			}),
		);
		const detail: CashierDetail = {
			userId: target.id,
			username: target.username,
			daily,
			hourly,
			shifts: shiftRows.map((r) => ({
				shiftId: r.shiftId,
				cashierName: r.cashierName ?? "Tidak tercatat",
				status: r.status,
				startTime: r.startTime,
				endTime: r.endTime,
				startingCash: r.startingCash,
				endingCash: r.endingCash,
				expectedCash: r.expectedCash,
				cashDifference:
					r.endingCash !== null && r.expectedCash !== null
						? r.endingCash - r.expectedCash
						: null,
				orderCount: r.orderCount,
				totalSales: Number(r.totalSales ?? 0),
			})),
		};
		return ok(c, detail);
	},
);

reportRoutes.use("*", requirePermission("report.view"));

reportRoutes.get("/dashboard-summary", async (c) => {
	const db = createWorkspaceDb(c);
	const [sales] = await db
		.select({
			totalOrders: count(),
			totalRevenue: sum(schema.orders.netTotal),
		})
		.from(schema.orders)
		.where(eq(schema.orders.status, "paid"));

	const [lowStock] = await db
		.select({ total: count() })
		.from(schema.products)
		.where(
			and(isNull(schema.products.deletedAt), lte(schema.products.stock, 10)),
		);

	const summary: DashboardSummary = {
		totalOrders: sales?.totalOrders ?? 0,
		totalRevenue: Number(sales?.totalRevenue ?? 0),
		lowStockCount: lowStock?.total ?? 0,
	};
	return ok(c, summary);
});

reportRoutes.get("/low-stock", async (c) => {
	const rawThreshold = Number(c.req.query("threshold") ?? 10);
	const threshold =
		Number.isFinite(rawThreshold) && rawThreshold >= 0
			? Math.floor(rawThreshold)
			: 10;
	const db = createWorkspaceDb(c);
	const rows: Product[] = await db
		.select()
		.from(schema.products)
		.where(
			and(
				isNull(schema.products.deletedAt),
				lte(schema.products.stock, threshold),
			),
		)
		.orderBy(byRowid(schema.products));
	return ok(c, rows);
});

reportRoutes.get("/sales", async (c) => {
	const db = createWorkspaceDb(c);
	const rows: Order[] = await db
		.select()
		.from(schema.orders)
		.where(eq(schema.orders.status, "paid"))
		// Old plan walked idx_orders_status_created_at: created_at, then rowid.
		.orderBy(schema.orders.createdAt, byRowid(schema.orders));
	return ok(c, rows);
});

reportRoutes.get("/products", async (c) => {
	const parsed = reportDateRange.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid date range", 400, parsed.error.issues);
	const { start, end } = jakartaRange(
		parsed.data.startDate,
		parsed.data.endDate,
	);
	const db = createWorkspaceDb(c);
	const quantity = sum(schema.orderItems.quantity);
	const rows = await db
		.select({
			productId: schema.orderItems.productId,
			productName: max(schema.orderItems.productName),
			totalQuantity: quantity,
			totalRevenue: sum(schema.orderItems.netSubtotal),
		})
		.from(schema.orderItems)
		.innerJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId))
		.where(paidInRange(start, end))
		.groupBy(schema.orderItems.productId)
		.orderBy(desc(quantity), schema.orderItems.productId);
	const report: ProductPerformanceReport = {
		products: rows.map((r) => ({
			productId: r.productId,
			productName: r.productName ?? "",
			totalQuantity: Number(r.totalQuantity ?? 0),
			totalRevenue: Number(r.totalRevenue ?? 0),
		})),
	};
	return ok(c, report);
});

reportRoutes.get("/payment-methods", async (c) => {
	const parsed = reportDateRange.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid date range", 400, parsed.error.issues);
	const { start, end } = jakartaRange(
		parsed.data.startDate,
		parsed.data.endDate,
	);
	const db = createWorkspaceDb(c);
	const sales = sum(schema.orders.netTotal);
	const rows = await db
		.select({
			paymentMethodId: schema.orders.paymentMethodId,
			paymentMethodName: schema.paymentMethods.name,
			orderCount: count(),
			totalSales: sales,
		})
		.from(schema.orders)
		.leftJoin(
			schema.paymentMethods,
			eq(schema.paymentMethods.id, schema.orders.paymentMethodId),
		)
		.where(paidInRange(start, end))
		.groupBy(schema.orders.paymentMethodId)
		.orderBy(desc(sales), schema.orders.paymentMethodId);
	const report: PaymentMethodPerformance[] = rows.map((r) => ({
		paymentMethodId: r.paymentMethodId,
		// NULL method: order paid via Midtrans webhook or other path that sets no method
		paymentMethodName: r.paymentMethodName ?? "Tidak tercatat",
		orderCount: r.orderCount,
		totalSales: Number(r.totalSales ?? 0),
	}));
	return ok(c, report);
});

// ponytail: orders have no cancelled_at; the range filters on orderTime (like paid reports).
reportRoutes.get("/cancellations", async (c) => {
	const parsed = reportDateRange.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid date range", 400, parsed.error.issues);
	const { start, end } = jakartaRange(
		parsed.data.startDate,
		parsed.data.endDate,
	);
	const db = createWorkspaceDb(c);
	const cancelled = count();
	const rows = await db
		.select({
			reasonId: schema.orders.cancellationReasonId,
			reason: schema.cancellationReasons.reason,
			cancelledOrders: cancelled,
		})
		.from(schema.orders)
		.leftJoin(
			schema.cancellationReasons,
			eq(schema.cancellationReasons.id, schema.orders.cancellationReasonId),
		)
		.where(
			and(
				eq(schema.orders.status, "cancelled"),
				gte(orderTime, start),
				lt(orderTime, end),
			),
		)
		.groupBy(schema.orders.cancellationReasonId)
		.orderBy(desc(cancelled), schema.orders.cancellationReasonId);
	const report: CancellationReport[] = rows.map((r) => ({
		reasonId: r.reasonId,
		reason: r.reason ?? "Tidak tercatat",
		cancelledOrders: r.cancelledOrders,
	}));
	return ok(c, report);
});

// ponytail: cost comes from order_items.cost_price_at_sale (snapshot at sale). Items sold
// before the snapshot existed (or products with cost 0) count as cost 0, so profit = revenue.
const cogs = sql<number>`coalesce(sum(${schema.orderItems.quantity} * ${schema.orderItems.costPriceAtSale}), 0)`;

// ponytail: series is dense (one row per Jakarta day, empty days 0); totals are the series sums.
// Two queries: joining items into the revenue query would repeat net_total per item.
reportRoutes.get("/profit-summary", async (c) => {
	const parsed = reportDateRange.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid date range", 400, parsed.error.issues);
	const { startDate, endDate } = parsed.data;
	const { start, end } = jakartaRange(startDate, endDate);
	const db = createWorkspaceDb(c);
	const day = sql<string>`date(${orderTime}, '+7 hours')`;
	const sales = await db
		.select({
			date: day,
			orderCount: count(),
			totalRevenue: sum(schema.orders.netTotal),
		})
		.from(schema.orders)
		.where(paidInRange(start, end))
		.groupBy(day);
	const costs = await db
		.select({ date: day, totalCogs: cogs })
		.from(schema.orders)
		.leftJoin(
			schema.orderItems,
			eq(schema.orderItems.orderId, schema.orders.id),
		)
		.where(paidInRange(start, end))
		.groupBy(day);
	const salesByDay = new Map(sales.map((r) => [r.date, r]));
	const costByDay = new Map(costs.map((r) => [r.date, r.totalCogs]));
	const series: ProfitSummary["series"] = [];
	for (
		let t = Date.parse(`${startDate}T00:00:00Z`);
		t <= Date.parse(`${endDate}T00:00:00Z`);
		t += 86_400_000
	) {
		const date = new Date(t).toISOString().slice(0, 10);
		const totalRevenue = Number(salesByDay.get(date)?.totalRevenue ?? 0);
		const totalCogs = Math.round(Number(costByDay.get(date) ?? 0));
		series.push({
			date,
			orderCount: salesByDay.get(date)?.orderCount ?? 0,
			totalRevenue,
			totalCogs,
			grossProfit: totalRevenue - totalCogs,
		});
	}
	const total = (k: "orderCount" | "totalRevenue" | "totalCogs") =>
		series.reduce((a, r) => a + r[k], 0);
	const totalRevenue = total("totalRevenue");
	const totalCogs = total("totalCogs");
	const summary: ProfitSummary = {
		orderCount: total("orderCount"),
		totalRevenue,
		totalCogs,
		grossProfit: totalRevenue - totalCogs,
		series,
	};
	return ok(c, summary);
});

reportRoutes.get("/profit-products", async (c) => {
	const parsed = reportDateRange.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid date range", 400, parsed.error.issues);
	const { start, end } = jakartaRange(
		parsed.data.startDate,
		parsed.data.endDate,
	);
	const db = createWorkspaceDb(c);
	const revenue = sum(schema.orderItems.netSubtotal);
	const rows = await db
		.select({
			productId: schema.orderItems.productId,
			productName: max(schema.orderItems.productName),
			totalSold: sum(schema.orderItems.quantity),
			totalRevenue: revenue,
			totalCogs: cogs,
		})
		.from(schema.orderItems)
		.innerJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId))
		.where(paidInRange(start, end))
		.groupBy(schema.orderItems.productId);
	const products: ProductProfitReport["products"] = rows
		.map((r) => {
			const totalRevenue = Number(r.totalRevenue ?? 0);
			const totalCogs = Math.round(Number(r.totalCogs ?? 0));
			return {
				productId: r.productId,
				productName: r.productName ?? "",
				totalSold: Number(r.totalSold ?? 0),
				totalRevenue,
				totalCogs,
				grossProfit: totalRevenue - totalCogs,
			};
		})
		.sort(
			(a, b) =>
				b.grossProfit - a.grossProfit || a.productId.localeCompare(b.productId),
		);
	return ok(c, { products });
});

// ponytail: a promo's usage = paid orders with applied_promotion_id; discount is the order-level
// discount_amount. Orders without a promo are not listed (they are not promo usage).
reportRoutes.get("/promotions", async (c) => {
	const parsed = reportDateRange.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid date range", 400, parsed.error.issues);
	const { start, end } = jakartaRange(
		parsed.data.startDate,
		parsed.data.endDate,
	);
	const db = createWorkspaceDb(c);
	const discount = sum(schema.orders.discountAmount);
	const rows = await db
		.select({
			promotionId: schema.orders.appliedPromotionId,
			name: max(schema.promotions.name),
			discountType: max(schema.promotions.discountType),
			discountValue: max(schema.promotions.discountValue),
			usageCount: count(),
			totalDiscount: discount,
		})
		.from(schema.orders)
		.leftJoin(
			schema.promotions,
			eq(schema.promotions.id, schema.orders.appliedPromotionId),
		)
		.where(
			and(paidInRange(start, end), isNotNull(schema.orders.appliedPromotionId)),
		)
		.groupBy(schema.orders.appliedPromotionId)
		.orderBy(desc(count()), schema.orders.appliedPromotionId);
	const report: PromotionUsage[] = rows.map((r) => ({
		promotionId: r.promotionId,
		name: r.name ?? "Tidak tercatat",
		discountType: r.discountType,
		discountValue: r.discountValue,
		usageCount: r.usageCount,
		totalDiscount: Number(r.totalDiscount ?? 0),
	}));
	return ok(c, report);
});

// ponytail: shifts are selected by start_time (Jakarta day). expectedCash is the stored column
// set when the shift closes (see /shifts/end); open shifts have none, so cashDifference is null.
reportRoutes.get("/shift-summary", async (c) => {
	const parsed = reportDateRange.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid date range", 400, parsed.error.issues);
	const { start, end } = jakartaRange(
		parsed.data.startDate,
		parsed.data.endDate,
	);
	const db = createWorkspaceDb(c);
	const s = schema.shifts;
	const rows = await db
		.select({
			shiftId: s.id,
			cashierName: max(schema.user.name),
			status: s.status,
			startTime: s.startTime,
			endTime: s.endTime,
			startingCash: s.startingCash,
			endingCash: s.endingCash,
			expectedCash: s.expectedCash,
			orderCount: count(schema.orders.id),
			totalSales: sum(schema.orders.netTotal),
		})
		.from(s)
		.leftJoin(schema.user, eq(schema.user.id, s.userId))
		.leftJoin(
			schema.orders,
			and(eq(schema.orders.shiftId, s.id), eq(schema.orders.status, "paid")),
		)
		.where(and(gte(s.startTime, start), lt(s.startTime, end)))
		.groupBy(s.id)
		.orderBy(desc(s.startTime), s.id);
	const report: ShiftSummary[] = rows.map((r) => ({
		shiftId: r.shiftId,
		cashierName: r.cashierName ?? "Tidak tercatat",
		status: r.status,
		startTime: r.startTime,
		endTime: r.endTime,
		startingCash: r.startingCash,
		endingCash: r.endingCash,
		expectedCash: r.expectedCash,
		cashDifference:
			r.endingCash !== null && r.expectedCash !== null
				? r.endingCash - r.expectedCash
				: null,
		orderCount: r.orderCount,
		totalSales: Number(r.totalSales ?? 0),
	}));
	return ok(c, report);
});

const employeeMetricsQuery = reportDateRange.extend({
	commissionRate: z.coerce.number().min(0).max(100).default(0),
	salesTarget: z.coerce.number().min(0).default(0),
});

reportRoutes.get("/employees", async (c) => {
	const parsed = employeeMetricsQuery.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid query", 400, parsed.error.issues);
	const { start, end } = jakartaRange(
		parsed.data.startDate,
		parsed.data.endDate,
	);
	const { commissionRate, salesTarget } = parsed.data;
	const db = createWorkspaceDb(c);
	const s = schema.shifts;
	const rows = await db
		.select({
			userId: s.userId,
			cashierName: schema.user.name,
			shiftId: s.id,
			startTime: s.startTime,
			endTime: s.endTime,
			orderCount: count(schema.orders.id),
			totalSales: sum(schema.orders.netTotal),
		})
		.from(s)
		.leftJoin(schema.user, eq(schema.user.id, s.userId))
		.leftJoin(
			schema.orders,
			and(eq(schema.orders.shiftId, s.id), eq(schema.orders.status, "paid")),
		)
		.where(and(gte(s.startTime, start), lt(s.startTime, end)))
		.groupBy(s.id);

	const byUser = new Map<
		string,
		{
			userId: string;
			cashierName: string;
			shifts: { openedAt: string; closedAt: string | null }[];
			orderCount: number;
			totalSales: number;
		}
	>();
	for (const r of rows) {
		const key = r.userId ?? "unknown";
		const existing = byUser.get(key) ?? {
			userId: key,
			cashierName: r.cashierName ?? "Tidak tercatat",
			shifts: [],
			orderCount: 0,
			totalSales: 0,
		};
		existing.shifts.push({ openedAt: r.startTime, closedAt: r.endTime });
		existing.orderCount += r.orderCount;
		existing.totalSales += Number(r.totalSales ?? 0);
		byUser.set(key, existing);
	}

	const report = Array.from(byUser.values())
		.map((entry) => {
			const attendance = summarizeAttendance(entry.shifts);
			return {
				userId: entry.userId,
				cashierName: entry.cashierName,
				shiftCount: attendance.shiftCount,
				totalMinutes: attendance.totalMinutes,
				orderCount: entry.orderCount,
				totalSales: entry.totalSales,
				commission: calculateCommission(entry.totalSales, commissionRate),
				targetAchievement: calculateTargetAchievement(
					entry.totalSales,
					salesTarget,
				),
			};
		})
		.sort((a, b) => b.totalSales - a.totalSales);

	return ok(c, report);
});

const stockForecastQuery = z.object({
	windowDays: z.coerce.number().int().min(1).max(365).default(30),
	targetDays: z.coerce.number().int().min(1).max(365).default(14),
});

reportRoutes.get("/stock-forecast", async (c) => {
	const parsed = stockForecastQuery.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid query", 400, parsed.error.issues);
	const { windowDays, targetDays } = parsed.data;
	const cutoff = new Date(Date.now() - windowDays * 86_400_000)
		.toISOString()
		.slice(0, 19)
		.replace("T", " ");
	const db = createWorkspaceDb(c);
	const rows = await db
		.select({
			productId: schema.products.id,
			name: schema.products.name,
			stock: schema.products.stock,
			soldQty: sql<number>`coalesce(sum(case when ${schema.orders.status} = 'paid' and ${schema.orders.createdAt} >= ${cutoff} then ${schema.orderItems.quantity} else 0 end), 0)`,
		})
		.from(schema.products)
		.leftJoin(
			schema.orderItems,
			eq(schema.orderItems.productId, schema.products.id),
		)
		.leftJoin(schema.orders, eq(schema.orders.id, schema.orderItems.orderId))
		.groupBy(schema.products.id);

	const report = rows
		.map((r) => {
			const currentStock = Number(r.stock ?? 0);
			const soldQty = Number(r.soldQty ?? 0);
			return {
				productId: r.productId,
				name: r.name,
				stock: currentStock,
				soldQty,
				dailySalesRate: calculateDailySalesRate(soldQty, windowDays),
				daysOfStockLeft: estimateDaysOfStockLeft(
					currentStock,
					soldQty,
					windowDays,
				),
				suggestedRestockQty: suggestRestockQty(
					currentStock,
					soldQty,
					windowDays,
					targetDays,
				),
				isDeadStock: isDeadStock(currentStock, soldQty),
			};
		})
		.sort((a, b) => {
			if (a.daysOfStockLeft === null && b.daysOfStockLeft === null) return 0;
			if (a.daysOfStockLeft === null) return 1;
			if (b.daysOfStockLeft === null) return -1;
			return a.daysOfStockLeft - b.daysOfStockLeft;
		});

	return ok(c, report);
});

const marginAnalysisQuery = z.object({
	minMarginPercent: z.coerce.number().min(0).max(99).default(20),
	targetMarginPercent: z.coerce.number().min(0).max(99).default(30),
});

reportRoutes.get("/margin-analysis", async (c) => {
	const parsed = marginAnalysisQuery.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Invalid query", 400, parsed.error.issues);
	const { minMarginPercent, targetMarginPercent } = parsed.data;
	const db = createWorkspaceDb(c);
	const rows = await db
		.select({
			productId: schema.products.id,
			name: schema.products.name,
			categoryName: schema.categories.name,
			price: schema.products.price,
			costPrice: schema.products.costPrice,
		})
		.from(schema.products)
		.leftJoin(
			schema.categories,
			eq(schema.categories.id, schema.products.categoryId),
		)
		.orderBy(schema.products.name);

	const report = rows
		.map((r) => {
			const price = Number(r.price ?? 0);
			const costPrice = Number(r.costPrice ?? 0);
			const { grossProfit, marginPercent } = calculateGrossMargin(
				price,
				costPrice,
			);
			return {
				productId: r.productId,
				name: r.name,
				categoryName: r.categoryName ?? "-",
				price,
				costPrice,
				grossProfit,
				marginPercent,
				isLowMargin: isLowMargin(price, costPrice, minMarginPercent),
				recommendedPrice: recommendPriceForMargin(
					costPrice,
					targetMarginPercent,
				),
			};
		})
		.sort((a, b) => a.marginPercent - b.marginPercent);

	return ok(c, report);
});

reportRoutes.get("/export", requirePermission("report.view"), async (c) => {
	const type = c.req.query("type") === "expenses" ? "expenses" : "orders";
	const start = c.req.query("startDate");
	const end = c.req.query("endDate");
	const db = createWorkspaceDb(c);

	if (type === "expenses") {
		const filters = [];
		if (start && /^\d{4}-\d{2}-\d{2}$/.test(start)) {
			filters.push(gte(schema.expenses.date, start));
		}
		if (end && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
			filters.push(lte(schema.expenses.date, end));
		}
		const rows = await db
			.select({
				date: schema.expenses.date,
				category: schema.expenses.category,
				amount: schema.expenses.amount,
				note: schema.expenses.note,
			})
			.from(schema.expenses)
			.where(filters.length > 0 ? and(...filters) : undefined)
			.orderBy(desc(schema.expenses.date));
		const csv = buildCsv(
			["date", "category", "amount", "note"],
			rows.map((r) => [r.date, r.category, r.amount, r.note ?? ""]),
		);
		return new Response(csv, {
			status: 200,
			headers: {
				"content-type": "text/csv; charset=utf-8",
				"content-disposition": 'attachment; filename="expenses-report.csv"',
			},
		});
	}

	const filters = [];
	if (start && /^\d{4}-\d{2}-\d{2}$/.test(start)) {
		filters.push(gte(schema.orders.createdAt, `${start}T00:00:00.000Z`));
	}
	if (end && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
		filters.push(lte(schema.orders.createdAt, `${end}T23:59:59.999Z`));
	}
	const rows = await db
		.select({
			orderNumber: schema.orders.orderNumber,
			createdAt: schema.orders.createdAt,
			type: schema.orders.type,
			status: schema.orders.status,
			grossTotal: schema.orders.grossTotal,
			discountAmount: schema.orders.discountAmount,
			taxAmount: schema.orders.taxAmount,
			serviceChargeAmount: schema.orders.serviceChargeAmount,
			netTotal: schema.orders.netTotal,
		})
		.from(schema.orders)
		.where(filters.length > 0 ? and(...filters) : undefined)
		.orderBy(desc(schema.orders.createdAt));

	const csv = buildCsv(
		[
			"order_number",
			"created_at",
			"type",
			"status",
			"gross_total",
			"discount_amount",
			"tax_amount",
			"service_charge_amount",
			"net_total",
		],
		rows.map((r) => [
			r.orderNumber,
			r.createdAt,
			r.type,
			r.status,
			r.grossTotal,
			r.discountAmount,
			r.taxAmount,
			r.serviceChargeAmount,
			r.netTotal,
		]),
	);
	return new Response(csv, {
		status: 200,
		headers: {
			"content-type": "text/csv; charset=utf-8",
			"content-disposition": 'attachment; filename="orders-report.csv"',
		},
	});
});

reportRoutes.get(
	"/tax-summary",
	requirePermission("report.view"),
	async (c) => {
		const start = c.req.query("startDate");
		const end = c.req.query("endDate");
		const format = c.req.query("format");
		const db = createWorkspaceDb(c);

		const filters = [eq(schema.orders.status, "paid")];
		if (start && /^\d{4}-\d{2}-\d{2}$/.test(start)) {
			filters.push(gte(schema.orders.createdAt, `${start}T00:00:00.000Z`));
		}
		if (end && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
			filters.push(lte(schema.orders.createdAt, `${end}T23:59:59.999Z`));
		}

		const rows = await db
			.select({
				createdAt: schema.orders.createdAt,
				grossTotal: schema.orders.grossTotal,
				discountAmount: schema.orders.discountAmount,
				taxAmount: schema.orders.taxAmount,
				serviceChargeAmount: schema.orders.serviceChargeAmount,
				netTotal: schema.orders.netTotal,
			})
			.from(schema.orders)
			.where(and(...filters));

		const byMonth = new Map<
			string,
			{
				month: string;
				orderCount: number;
				grossTotal: number;
				discountAmount: number;
				taxAmount: number;
				serviceChargeAmount: number;
				netTotal: number;
			}
		>();
		const totals = {
			orderCount: 0,
			grossTotal: 0,
			discountAmount: 0,
			taxAmount: 0,
			serviceChargeAmount: 0,
			netTotal: 0,
		};

		for (const r of rows) {
			const month = r.createdAt.slice(0, 7);
			const bucket = byMonth.get(month) ?? {
				month,
				orderCount: 0,
				grossTotal: 0,
				discountAmount: 0,
				taxAmount: 0,
				serviceChargeAmount: 0,
				netTotal: 0,
			};
			const gross = Number(r.grossTotal ?? 0);
			const discount = Number(r.discountAmount ?? 0);
			const tax = Number(r.taxAmount ?? 0);
			const sc = Number(r.serviceChargeAmount ?? 0);
			const net = Number(r.netTotal ?? 0);

			bucket.orderCount += 1;
			bucket.grossTotal += gross;
			bucket.discountAmount += discount;
			bucket.taxAmount += tax;
			bucket.serviceChargeAmount += sc;
			bucket.netTotal += net;
			byMonth.set(month, bucket);

			totals.orderCount += 1;
			totals.grossTotal += gross;
			totals.discountAmount += discount;
			totals.taxAmount += tax;
			totals.serviceChargeAmount += sc;
			totals.netTotal += net;
		}

		const months = [...byMonth.values()].sort((a, b) =>
			a.month.localeCompare(b.month),
		);

		if (format === "csv") {
			const csv = buildCsv(
				[
					"month",
					"order_count",
					"gross_total",
					"discount_amount",
					"tax_amount",
					"service_charge_amount",
					"net_total",
				],
				months.map((m) => [
					m.month,
					m.orderCount,
					m.grossTotal,
					m.discountAmount,
					m.taxAmount,
					m.serviceChargeAmount,
					m.netTotal,
				]),
			);
			return new Response(csv, {
				status: 200,
				headers: {
					"content-type": "text/csv; charset=utf-8",
					"content-disposition":
						'attachment; filename="tax-summary-report.csv"',
				},
			});
		}

		return ok(c, { months, totals });
	},
);
