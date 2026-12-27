import type {
	CancellationReport,
	CashierDetail,
	CashierPerformance,
	DashboardSummary,
	PaymentMethodPerformance,
	ProductPerformance,
	ProductProfit,
	ProfitDay,
	PromotionUsage,
	ShiftSummary,
} from "@lokakas/shared";
import { describe, expect, it } from "vitest";
import {
	emptyOn404,
	paginate,
	stockChangeType,
	toCancellationReport,
	toCashierDetail,
	toCashierPerformance,
	toCreateOrderPayload,
	toCustomerList,
	toDashboardSummary,
	toLowStock,
	toOrderDetail,
	toOrderList,
	toPayManualPayload,
	toPaymentMethodPerformance,
	toProduct,
	toProductList,
	toProductPayload,
	toProductPerformance,
	toProductProfit,
	toProfitSummary,
	toPromotionsReport,
	toSalesReport,
	toShiftSummary,
	toStockHistory,
	toUserList,
	utc,
} from "./adapters";
import { HttpError } from "./http";

const cats = [{ id: 1, name: "Drinks" }];
const products = [
	{ id: "p1", name: "Coffee", price: 18000, stock: 5, categoryId: 1 },
	{ id: "p2", name: "Tea", price: 12000, stock: 0, categoryId: null },
];

describe("worker adapters (positive)", () => {
	it("maps flat camelCase products to the shape components read", () => {
		const r = toProductList(products, cats);
		expect(r.products).toHaveLength(2);
		expect(r.products[0]).toMatchObject({
			id: "p1",
			price: 18000,
			categories: [{ id: 1, name: "Drinks" }],
		});
		expect(r.products[1].categories).toEqual([]);
		expect(r.pagination.total_data).toBe(2);
	});

	it("filters and paginates client-side", () => {
		expect(
			toProductList(products, cats, { search: "tea" }).products,
		).toHaveLength(1);
		expect(toProductList(products, cats, { category: 1 }).products[0].id).toBe(
			"p1",
		);
		const r = toProductList(products, cats, { limit: 1, page: 2 });
		expect(r.products[0].id).toBe("p2");
		expect(r.pagination).toMatchObject({ current_page: 2, total_page: 2 });
	});

	it("maps product detail options", () => {
		const p = toProduct(products[0], cats, [
			{ id: "o1", name: "Large", additionalPrice: 3000 },
		]);
		expect(p.options?.[0]).toMatchObject({ id: "o1", additional_price: 3000 });
	});

	it("maps dashboard summary", () => {
		expect(
			toDashboardSummary(
				{ totalOrders: 1, totalRevenue: 36000, lowStockCount: 3 },
				4,
			),
		).toMatchObject({ total_orders: 1, total_sales: 36000, total_products: 4 });
	});

	it("groups paid orders per day and respects range", () => {
		const rows = [
			{ createdAt: "2026-12-01 10:00:00", netTotal: 100 },
			{ createdAt: "2026-12-01 12:00:00", netTotal: 50 },
			{ createdAt: "2026-11-01 12:00:00", netTotal: 7 },
		];
		expect(toSalesReport(rows, "2026-12-01", "2026-12-31")).toEqual([
			{ date: "2026-12-01", order_count: 2, total_sales: 150 },
		]);
	});

	it("maps orders and filters by status", () => {
		const rows = [
			{
				id: "o1",
				orderNumber: "A1",
				status: "paid",
				netTotal: 36000,
				userId: "u1",
				createdAt: "x",
			},
			{
				id: "o2",
				orderNumber: "A2",
				status: "open",
				netTotal: 1,
				userId: "u1",
				createdAt: "x",
			},
		];
		const r = toOrderList(rows, { statuses: ["paid"] });
		expect(r.orders).toHaveLength(1);
		expect(r.orders[0]).toMatchObject({
			queue_number: "A1",
			is_paid: true,
			net_total: 36000,
		});
	});

	it("maps customers, users, low stock, stock history", () => {
		expect(
			toCustomerList([{ id: "c", name: "Ann", phone: null }]).customers[0],
		).toMatchObject({ name: "Ann" });
		expect(
			toUserList([
				{ id: "u", name: "Adm", email: "a@b", role: "admin", isActive: true },
			]).users[0],
		).toMatchObject({ username: "Adm", is_active: true });
		expect(toLowStock(products)[0]).toEqual({
			product_id: "p1",
			product_name: "Coffee",
			stock: 5,
		});
		expect(
			toStockHistory([
				{
					id: "h",
					changeAmount: -1,
					previousStock: 5,
					newStock: 4,
					reason: "sale",
				},
			]).history[0],
		).toMatchObject({
			current_stock: 4,
			note: "sale",
			change_type: "correction",
		});
	});

	it("derives stock change type from reason and amount", () => {
		expect(stockChangeType("Order ORD-1", -2)).toBe("sale");
		expect(stockChangeType("Restock mingguan", 5)).toBe("restock");
		expect(stockChangeType("Hitung ulang", -1)).toBe("correction");
	});
});

describe("worker adapters (negative)", () => {
	it("unknown or malformed stock reason still gets a type", () => {
		expect(stockChangeType(undefined, undefined)).toBe("correction");
		expect(stockChangeType("", 0)).toBe("correction");
		expect(stockChangeType("Orderly", -1)).toBe("correction");
	});

	it("empty or malformed data yields empty lists, no throw", () => {
		for (const bad of [[], undefined, null, {}]) {
			expect(toProductList(bad, []).products).toEqual([]);
			expect(toOrderList(bad).orders).toEqual([]);
			expect(toCustomerList(bad).customers).toEqual([]);
			expect(toUserList(bad).users).toEqual([]);
			expect(toSalesReport(bad)).toEqual([]);
		}
		expect(paginate([]).pagination.total_page).toBe(1);
		expect(toDashboardSummary(undefined).total_sales).toBe(0);
	});

	it("emptyOn404 swallows 404 only", async () => {
		const err = (status: number) =>
			Promise.reject(new HttpError("x", { status } as never));
		expect(await emptyOn404(err(404), "empty")).toBe("empty");
		await expect(emptyOn404(err(500), "empty")).rejects.toThrow();
	});
});

describe("worker adapters (dates)", () => {
	it("utc parses SQLite datetime('now') as UTC, not local time", () => {
		expect(utc("2026-12-06 10:30:00")).toBe("2026-12-06T10:30:00Z");
		expect(new Date(utc("2026-12-06 10:30:00")).toISOString()).toBe(
			"2026-12-06T10:30:00.000Z",
		);
		expect(utc("2026-12-06T10:30:00.000Z")).toBe("2026-12-06T10:30:00.000Z");
		expect(utc(null)).toBeUndefined();
		expect(utc(undefined)).toBeUndefined();
	});

	it("applies utc to created_at of mapped orders", () => {
		const r = toOrderList([
			{ id: "o", status: "open", createdAt: "2026-12-06 23:30:00" },
		]);
		expect(r.orders[0].created_at).toBe("2026-12-06T23:30:00Z");
	});
});

describe("checkout payloads follow the Worker zod schemas", () => {
	it("createOrderSchema: camelCase, take_away, optionIds, customerId", () => {
		expect(
			toCreateOrderPayload(
				[
					{ product: { id: "p1" }, quantity: 2 },
					{ product: { id: "p2" }, variant: { id: "o1" }, quantity: 1 },
				],
				"takeaway",
				"c1",
			),
		).toEqual({
			type: "take_away",
			customerId: "c1",
			items: [
				{ productId: "p1", quantity: 2, optionIds: undefined },
				{ productId: "p2", quantity: 1, optionIds: ["o1"] },
			],
		});
	});

	it("createOrderSchema: trims note and omits whitespace-only note", () => {
		const body = toCreateOrderPayload(
			[
				{ product: { id: "p1" }, quantity: 1, note: "  no sugar  " },
				{ product: { id: "p2" }, quantity: 1, note: "   " },
			],
			"dine_in",
		);
		expect(body.items.map((i) => i.note)).toEqual(["no sugar", undefined]);
	});

	it("walk-in customer and dine_in are left as-is, no snake_case keys", () => {
		const body = toCreateOrderPayload(
			[{ product: { id: "p1" }, quantity: 1 }],
			"dine_in",
			null,
		);
		expect(body.type).toBe("dine_in");
		expect(body.customerId).toBeUndefined();
		expect(JSON.stringify(body)).not.toMatch(/product_id|customer_id|options/);
	});

	it("payManualSchema: only paymentMethodId and cashReceived", () => {
		expect(toPayManualPayload(1, 50000)).toEqual({
			paymentMethodId: 1,
			cashReceived: 50000,
		});
	});

	it("createProductSchema: single categoryId and costPrice", () => {
		expect(
			toProductPayload({
				name: "Es Teh",
				categoryIds: [2],
				price: 7000,
				costPrice: 2500,
				stock: 20,
			}),
		).toEqual({
			name: "Es Teh",
			categoryId: 2,
			price: 7000,
			costPrice: 2500,
			stock: 20,
		});
	});

	// PNTC: PROD-P21
	it("barcode/sku: trimmed, omitted when empty on create, null only when cleared on edit", () => {
		const base = {
			name: "X",
			categoryIds: [1],
			price: 1,
			costPrice: 0,
			stock: 0,
		};
		const create = toProductPayload({ ...base, barcode: " 899 ", sku: "  " });
		expect(create.barcode).toBe("899");
		expect("sku" in create).toBe(false);
		expect(
			"barcode" in toProductPayload({ ...base, barcode: "", sku: "" }),
		).toBe(false);
		const saved = { barcode: "899", sku: "S-1" };
		const same = toProductPayload(
			{ ...base, barcode: "899", sku: "S-1" },
			saved,
		);
		expect("barcode" in same || "sku" in same).toBe(false);
		const cleared = toProductPayload(
			{ ...base, barcode: "", sku: "S-2" },
			saved,
		);
		expect(cleared).toMatchObject({ barcode: null, sku: "S-2" });
		expect("barcode" in toProductPayload({ ...base, barcode: "" }, {})).toBe(
			false,
		);
	});

	// PNTC: PROD-P22
	it("search also matches barcode and SKU, case-insensitive", () => {
		const coded = [
			{ ...products[0], barcode: "8991001", sku: "KOPI-01" },
			{ ...products[1], barcode: null, sku: null },
		];
		const ids = (search: string) =>
			toProductList(coded, cats, { search }).products.map((p) => p.id);
		expect(ids("899100")).toEqual(["p1"]);
		expect(ids("kopi-01")).toEqual(["p1"]);
		expect(ids("tea")).toEqual(["p2"]);
		expect(toProductList(coded, cats).products[1].barcode).toBeUndefined();
	});

	it("product without category sends no categoryId", () => {
		expect(
			toProductPayload({
				name: "X",
				categoryIds: [],
				price: 1,
				costPrice: 0,
				stock: 0,
			}).categoryId,
		).toBeUndefined();
	});

	it("maps a paid Worker order with change", () => {
		expect(
			toOrderDetail({
				id: "o1",
				orderNumber: "ORD-1",
				status: "paid",
				grossTotal: 36000,
				discountAmount: 0,
				netTotal: 36000,
				cashReceived: 50000,
				changeDue: 14000,
				createdAt: "2026-12-06 10:00:00",
				items: [{ id: "i", productId: "p1", productName: "Kopi", quantity: 2 }],
			}),
		).toMatchObject({
			is_paid: true,
			gross_total: 36000,
			net_total: 36000,
			cash_received: 50000,
			change_due: 14000,
			created_at: "2026-12-06T10:00:00Z",
			items: [{ product_name: "Kopi", quantity: 2 }],
		});
	});

	it("open order has no change and tolerates missing fields", () => {
		const o = toOrderDetail({ id: "o", status: "open" });
		expect(o).toMatchObject({ net_total: 0, is_paid: false });
		expect(o.change_due).toBeUndefined();
		expect(o.items).toEqual([]);
	});
});

describe("report adapters: products and payment methods", () => {
	it("maps camelCase rows to the snake_case shape", () => {
		expect(
			toProductPerformance({
				products: [
					{
						productId: "p1",
						productName: "A",
						totalQuantity: 3,
						totalRevenue: 30000,
					},
				],
			}),
		).toEqual({
			products: [
				{
					product_id: "p1",
					product_name: "A",
					total_quantity: 3,
					total_revenue: 30000,
				},
			],
		});
		expect(
			toPaymentMethodPerformance([
				{
					paymentMethodId: 1,
					paymentMethodName: "Tunai",
					orderCount: 2,
					totalSales: 45000,
				},
			]),
		).toEqual([
			{
				payment_method_id: 1,
				payment_method_name: "Tunai",
				order_count: 2,
				total_sales: 45000,
			},
		]);
	});

	it("missing or malformed data yields empty", () => {
		expect(toProductPerformance(undefined)).toEqual({ products: [] });
		expect(toPaymentMethodPerformance(null)).toEqual([]);
	});
});

describe("report adapters: cashier performance and cancellations", () => {
	it("maps camelCase rows to the snake_case shape", () => {
		expect(
			toCashierPerformance([
				{
					userId: "u1",
					username: "Ani",
					orderCount: 2,
					totalSales: 30000,
					averageOrderValue: 15000,
					cancelledCount: 1,
					cancelledPercent: 33.3,
					refundedCount: 0,
					refundedPercent: 0,
					totalDiscount: 500,
					cashDifference: -2000,
				},
			]),
		).toEqual([
			{
				user_id: "u1",
				username: "Ani",
				order_count: 2,
				total_sales: 30000,
				average_order_value: 15000,
				cancelled_count: 1,
				cancelled_percent: 33.3,
				refunded_count: 0,
				refunded_percent: 0,
				total_discount: 500,
				cash_difference: -2000,
			},
		]);
		expect(
			toCancellationReport([
				{ reasonId: 1, reason: "Salah pesan", cancelledOrders: 2 },
			]),
		).toEqual([{ reason_id: 1, reason: "Salah pesan", cancelled_orders: 2 }]);
	});

	it("promotions and shift-summary map to snake_case", () => {
		expect(
			toPromotionsReport([
				{
					promotionId: "p1",
					name: "Promo",
					discountType: "fixed",
					discountValue: 5000,
					usageCount: 2,
					totalDiscount: 10000,
				},
			]),
		).toEqual([
			{
				promotion_id: "p1",
				name: "Promo",
				discount_type: "fixed_amount",
				discount_value: 5000,
				usage_count: 2,
				total_discount: 10000,
			},
		]);
		expect(
			toShiftSummary([
				{
					shiftId: "s1",
					cashierName: "Ani",
					status: "open",
					startTime: "2026-05-10 01:00:00",
					endTime: null,
					startingCash: 100,
					endingCash: null,
					expectedCash: null,
					cashDifference: null,
					orderCount: 1,
					totalSales: 5,
				},
			])[0],
		).toMatchObject({
			start_time: "2026-05-10T01:00:00Z",
			end_time: undefined,
			actual_cash_end: undefined,
			cash_difference: undefined,
		});
	});

	it("missing or malformed data yields empty", () => {
		expect(toPromotionsReport(null)).toEqual([]);
		expect(toShiftSummary(undefined)).toEqual([]);
		expect(toCashierPerformance(undefined)).toEqual([]);
		expect(toCancellationReport(null)).toEqual([]);
	});

	it("toProfitSummary maps series to one snake_case row per day", () => {
		expect(
			toProfitSummary({
				totalRevenue: 7,
				series: [
					{
						date: "2026-05-10",
						orderCount: 1,
						totalRevenue: 7,
						totalCogs: 2,
						grossProfit: 5,
					},
					{
						date: "2026-05-11",
						orderCount: 0,
						totalRevenue: 0,
						totalCogs: 0,
						grossProfit: 0,
					},
				],
			}),
		).toEqual([
			{
				date: "2026-05-10",
				order_count: 1,
				total_revenue: 7,
				total_cogs: 2,
				gross_profit: 5,
			},
			{
				date: "2026-05-11",
				order_count: 0,
				total_revenue: 0,
				total_cogs: 0,
				gross_profit: 0,
			},
		]);
		expect(toProfitSummary(null)).toEqual([]);
	});
});

describe("report adapters read the shared report rows", () => {
	it("full shared rows map to the snake_case views", () => {
		const summary: DashboardSummary = {
			totalOrders: 3,
			totalRevenue: 90000,
			lowStockCount: 1,
		};
		expect(toDashboardSummary(summary, 4)).toMatchObject({
			total_orders: 3,
			total_sales: 90000,
			low_stock_count: 1,
			total_products: 4,
		});
		const perf: ProductPerformance = {
			productId: "p1",
			productName: "A",
			totalQuantity: 2,
			totalRevenue: 20000,
		};
		expect(toProductPerformance({ products: [perf] }).products[0]).toEqual({
			product_id: "p1",
			product_name: "A",
			total_quantity: 2,
			total_revenue: 20000,
		});
		const pm: PaymentMethodPerformance = {
			paymentMethodId: null,
			paymentMethodName: "Tidak tercatat",
			orderCount: 1,
			totalSales: 7000,
		};
		expect(toPaymentMethodPerformance([pm])[0]).toMatchObject({
			payment_method_id: null,
			total_sales: 7000,
		});
		const cashier: CashierPerformance = {
			userId: null,
			username: "Tidak tercatat",
			orderCount: 1,
			totalSales: 3000,
			averageOrderValue: 3000,
			cancelledCount: 0,
			cancelledPercent: 0,
			refundedCount: 0,
			refundedPercent: 0,
			totalDiscount: 0,
			cashDifference: null,
		};
		expect(toCashierPerformance([cashier])[0]).toMatchObject({
			user_id: null,
			total_sales: 3000,
		});
		const detail: CashierDetail = {
			userId: "u1",
			username: "Ani",
			daily: [{ date: "2026-04-12", orderCount: 2, totalSales: 30000 }],
			hourly: [{ hour: 9, orderCount: 1, totalSales: 10000 }],
			shifts: [
				{
					shiftId: "s1",
					cashierName: "Ani",
					status: "closed",
					startTime: "2026-04-12 02:00:00",
					endTime: "2026-04-12 10:00:00",
					startingCash: 100000,
					endingCash: 129000,
					expectedCash: 130000,
					cashDifference: -1000,
					orderCount: 2,
					totalSales: 30000,
				},
			],
		};
		const mappedDetail = toCashierDetail(detail);
		expect(mappedDetail.user_id).toBe("u1");
		expect(mappedDetail.daily[0]).toEqual({
			date: "2026-04-12",
			order_count: 2,
			total_sales: 30000,
		});
		expect(mappedDetail.hourly[0]).toMatchObject({
			hour: 9,
			label: "09:00",
			order_count: 1,
		});
		expect(mappedDetail.shifts[0]).toMatchObject({
			shift_id: "s1",
			cash_difference: -1000,
			start_time: "2026-04-12T02:00:00Z",
		});
		expect(toCashierDetail(undefined)).toMatchObject({
			daily: [],
			hourly: [],
			shifts: [],
		});
		const cancel: CancellationReport = {
			reasonId: null,
			reason: "Tidak tercatat",
			cancelledOrders: 2,
		};
		expect(toCancellationReport([cancel])[0]).toMatchObject({
			reason_id: null,
			cancelled_orders: 2,
		});
		const day: ProfitDay = {
			date: "2026-05-10",
			orderCount: 1,
			totalRevenue: 100,
			totalCogs: 40,
			grossProfit: 60,
		};
		expect(toProfitSummary({ series: [day] })[0]).toEqual({
			date: "2026-05-10",
			order_count: 1,
			total_revenue: 100,
			total_cogs: 40,
			gross_profit: 60,
		});
		const pp: ProductProfit = {
			productId: "p1",
			productName: "A",
			totalSold: 2,
			totalRevenue: 100,
			totalCogs: 40,
			grossProfit: 60,
		};
		expect(toProductProfit({ products: [pp] }).products[0]).toMatchObject({
			total_sold: 2,
			gross_profit: 60,
		});
		const promo: PromotionUsage = {
			promotionId: "pr1",
			name: "Promo",
			discountType: "percentage",
			discountValue: 10,
			usageCount: 2,
			totalDiscount: 500,
		};
		expect(toPromotionsReport([promo])[0]).toMatchObject({
			discount_type: "percentage",
			total_discount: 500,
		});
		const shift: ShiftSummary = {
			shiftId: "s1",
			cashierName: "Ani",
			status: "closed",
			startTime: "2026-05-10 01:00:00",
			endTime: "2026-05-10 09:00:00",
			startingCash: 100000,
			endingCash: 250000,
			expectedCash: 240000,
			cashDifference: 10000,
			orderCount: 2,
			totalSales: 27000,
		};
		expect(toShiftSummary([shift])[0]).toMatchObject({
			start_cash: 100000,
			expected_cash_end: 240000,
			actual_cash_end: 250000,
			cash_difference: 10000,
		});
	});
});
