import { z } from "zod";

/** Batas hari inklusif satu query report (series per hari dibangun sebesar rentang). */
export const MAX_REPORT_DAYS = 366;

/** Query semua `GET /reports/*` berbaris tanggal (hari toko Asia/Jakarta, inklusif). */
export const reportDateRange = z
	.object({
		startDate: z.iso.date(),
		endDate: z.iso.date(),
	})
	.refine((v) => v.startDate <= v.endDate, "startDate must be <= endDate")
	.refine(
		(v) =>
			(Date.parse(v.endDate) - Date.parse(v.startDate)) / 86_400_000 + 1 <=
			MAX_REPORT_DAYS,
		`date range must be at most ${MAX_REPORT_DAYS} days`,
	);

/** Data `GET /reports/dashboard-summary`. */
export const dashboardSummary = z.object({
	totalOrders: z.number().int(),
	totalRevenue: z.number(),
	lowStockCount: z.number().int(),
});

/** Baris `products` di data `GET /reports/products`. */
export const productPerformance = z.object({
	productId: z.string(),
	productName: z.string(),
	totalQuantity: z.number(),
	totalRevenue: z.number(),
});

/** Data `GET /reports/products`. */
export const productPerformanceReport = z.object({
	products: z.array(productPerformance),
});

/** Baris `GET /reports/payment-methods`. */
export const paymentMethodPerformance = z.object({
	paymentMethodId: z.number().int().nullable(),
	paymentMethodName: z.string(),
	orderCount: z.number().int(),
	totalSales: z.number(),
});

/** Baris `GET /reports/cashier-performance`. */
export const cashierPerformance = z.object({
	userId: z.string().nullable(),
	username: z.string(),
	orderCount: z.number().int(),
	totalSales: z.number().int(),
	averageOrderValue: z.number().int(),
	cancelledCount: z.number().int(),
	/** 0-100, dari order final (paid + cancelled + refunded) kasir tsb. */
	cancelledPercent: z.number().min(0).max(100),
	refundedCount: z.number().int(),
	refundedPercent: z.number().min(0).max(100),
	totalDiscount: z.number().int(),
	/** Jumlah ending - expected cash shift tertutup di rentang; null bila tidak ada. */
	cashDifference: z.number().int().nullable(),
});

/** Baris `GET /reports/cancellations`. */
export const cancellationReport = z.object({
	reasonId: z.number().int().nullable(),
	reason: z.string(),
	cancelledOrders: z.number().int(),
});

/** Satu hari di `series` `GET /reports/profit-summary`. */
export const profitDay = z.object({
	date: z.string(),
	orderCount: z.number().int(),
	totalRevenue: z.number(),
	totalCogs: z.number(),
	grossProfit: z.number(),
});

/** Data `GET /reports/profit-summary`: total dan `series` per hari. */
export const profitSummary = z.object({
	orderCount: z.number().int(),
	totalRevenue: z.number(),
	totalCogs: z.number(),
	grossProfit: z.number(),
	series: z.array(profitDay),
});

/** Baris `products` di data `GET /reports/profit-products`. */
export const productProfit = z.object({
	productId: z.string(),
	productName: z.string(),
	totalSold: z.number(),
	totalRevenue: z.number(),
	totalCogs: z.number(),
	grossProfit: z.number(),
});

/** Data `GET /reports/profit-products`. */
export const productProfitReport = z.object({
	products: z.array(productProfit),
});

/** Baris `GET /reports/promotions`. */
export const promotionUsage = z.object({
	promotionId: z.string().nullable(),
	name: z.string(),
	discountType: z.enum(["percentage", "fixed"]).nullable(),
	discountValue: z.number().int().nullable(),
	usageCount: z.number().int(),
	totalDiscount: z.number(),
});

/** Baris `GET /reports/shift-summary`. `cashDifference` null selama shift terbuka. */
export const shiftSummary = z.object({
	shiftId: z.string(),
	cashierName: z.string(),
	status: z.enum(["open", "closed"]),
	startTime: z.string(),
	endTime: z.string().nullable(),
	startingCash: z.number().int(),
	endingCash: z.number().int().nullable(),
	expectedCash: z.number().int().nullable(),
	cashDifference: z.number().int().nullable(),
	orderCount: z.number().int(),
	totalSales: z.number(),
});

/** Satu hari di `daily` `GET /reports/cashier-performance/:userId`. */
export const cashierDailySales = z.object({
	date: z.string(),
	orderCount: z.number().int(),
	totalSales: z.number().int(),
});

/** Satu jam (0-23, Asia/Jakarta) di `hourly` `GET /reports/cashier-performance/:userId`. */
export const cashierHourlySales = z.object({
	hour: z.number().int().min(0).max(23),
	orderCount: z.number().int(),
	totalSales: z.number().int(),
});

/** Data `GET /reports/cashier-performance/:userId`: tren harian, jam tersibuk, shift kasir. */
export const cashierDetail = z.object({
	userId: z.string(),
	username: z.string(),
	daily: z.array(cashierDailySales),
	hourly: z.array(cashierHourlySales),
	shifts: z.array(shiftSummary),
});

export type ReportDateRange = z.input<typeof reportDateRange>;
export type DashboardSummary = z.infer<typeof dashboardSummary>;
export type ProductPerformance = z.infer<typeof productPerformance>;
export type ProductPerformanceReport = z.infer<typeof productPerformanceReport>;
export type PaymentMethodPerformance = z.infer<typeof paymentMethodPerformance>;
export type CashierPerformance = z.infer<typeof cashierPerformance>;
export type CancellationReport = z.infer<typeof cancellationReport>;
export type ProfitDay = z.infer<typeof profitDay>;
export type ProfitSummary = z.infer<typeof profitSummary>;
export type ProductProfit = z.infer<typeof productProfit>;
export type ProductProfitReport = z.infer<typeof productProfitReport>;
export type PromotionUsage = z.infer<typeof promotionUsage>;
export type ShiftSummary = z.infer<typeof shiftSummary>;
export type CashierDailySales = z.infer<typeof cashierDailySales>;
export type CashierHourlySales = z.infer<typeof cashierHourlySales>;
export type CashierDetail = z.infer<typeof cashierDetail>;
