import { onlineManager, QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../http";

const m = vi.hoisted(() => ({
	canReadCategories: vi.fn(() => true),
	productsGet: vi.fn(),
	productsIdGet: vi.fn(),
	categoriesGet: vi.fn(),
	reportsProductsGet: vi.fn(),
	reportsPaymentMethodsGet: vi.fn(),
	reportsDashboardSummaryGet: vi.fn(),
	ordersGet: vi.fn(),
	ordersPost: vi.fn(),
	ordersIdGet: vi.fn(),
	ordersIdPayManualPost: vi.fn(),
	productsPost: vi.fn(),
	productsIdPatch: vi.fn(),
}));

vi.mock("../client", () => ({
	productsApi: {
		productsGet: m.productsGet,
		productsIdGet: m.productsIdGet,
		productsPost: m.productsPost,
		productsIdPatch: m.productsIdPatch,
	},
	categoriesApi: { categoriesGet: m.categoriesGet },
	reportsApi: {
		reportsProductsGet: m.reportsProductsGet,
		reportsPaymentMethodsGet: m.reportsPaymentMethodsGet,
		reportsDashboardSummaryGet: m.reportsDashboardSummaryGet,
	},
	ordersApi: {
		ordersGet: m.ordersGet,
		ordersPost: m.ordersPost,
		ordersIdGet: m.ordersIdGet,
		ordersIdPayManualPost: m.ordersIdPayManualPost,
	},
}));
vi.mock("@/lib/auth/rbac", () => ({
	useRBAC: () => ({}),
	hasApiAccess: () => m.canReadCategories(),
}));
vi.mock("@/lib/i18n", () => ({ default: { t: (k: string) => k } }));

import { orderDetailQueryOptions, ordersListQueryOptions } from "./orders";
import {
	productDetailQueryOptions,
	productsListQueryOptions,
} from "./products";
import {
	dashboardSummaryQueryOptions,
	paymentMethodPerformanceQueryOptions,
	productPerformanceQueryOptions,
} from "./reports";

const envelope = (data: unknown) => ({
	data: { success: true, message: "ok", data },
});
const notFound = () => new HttpError("404", { status: 404 } as never);
// biome-ignore lint/suspicious/noExplicitAny: test helper accepts any queryOptions
const fetchQ = (o: any): Promise<any> => new QueryClient().fetchQuery(o);

beforeEach(() => {
	vi.resetAllMocks();
	m.canReadCategories.mockReturnValue(true);
});

describe("product detail offline", () => {
	it("PNTC: OFFL-N14 runs the fetch while offline instead of pausing forever", async () => {
		onlineManager.setOnline(false);
		try {
			m.productsIdGet.mockRejectedValue(new HttpError("Network Error"));
			m.categoriesGet.mockResolvedValue(envelope([]));
			await expect(fetchQ(productDetailQueryOptions("p-1"))).rejects.toThrow(
				"Network Error",
			);
		} finally {
			onlineManager.setOnline(true);
		}
	});
});

describe("product reads without a category read key", () => {
	it("PNTC: AUTH-P63 list and detail skip GET /categories for a role that may not call it", async () => {
		m.canReadCategories.mockReturnValue(false);
		m.productsGet.mockResolvedValue(
			envelope([{ id: "p1", name: "Kopi", price: 1, stock: 1, categoryId: 1 }]),
		);
		m.productsIdGet.mockResolvedValue(
			envelope({ id: "p1", name: "Kopi", price: 1, stock: 1, categoryId: 1 }),
		);
		const list = await fetchQ(productsListQueryOptions());
		const one = await fetchQ(productDetailQueryOptions("p1"));
		expect(list.products[0].name).toBe("Kopi");
		expect(one.name).toBe("Kopi");
		expect(m.categoriesGet).not.toHaveBeenCalled();
	});
});

describe("query layer reads Worker responses", () => {
	it("products list shows Worker flat array", async () => {
		m.productsGet.mockResolvedValue(
			envelope([
				{ id: "p1", name: "Kopi", price: 18000, stock: 100, categoryId: 1 },
			]),
		);
		m.categoriesGet.mockResolvedValue(envelope([{ id: 1, name: "Minuman" }]));
		const r = await fetchQ(productsListQueryOptions({ limit: 100 }));
		expect(r.products[0]).toMatchObject({
			name: "Kopi",
			categories: [{ name: "Minuman" }],
		});
	});

	it("products list: empty array gives empty list", async () => {
		m.productsGet.mockResolvedValue(envelope([]));
		m.categoriesGet.mockResolvedValue(envelope([]));
		const r = await fetchQ(productsListQueryOptions());
		expect(r.products).toEqual([]);
	});

	it("orders history shows paid orders", async () => {
		m.ordersGet.mockResolvedValue(
			envelope([
				{ id: "o1", orderNumber: "A1", status: "paid", netTotal: 36000 },
			]),
		);
		const r = await fetchQ(ordersListQueryOptions({ statuses: ["paid"] }));
		expect(r.orders).toHaveLength(1);
	});

	it("report endpoints missing in Worker (404) resolve empty", async () => {
		m.reportsProductsGet.mockRejectedValue(notFound());
		m.reportsPaymentMethodsGet.mockRejectedValue(notFound());
		expect(
			await fetchQ(productPerformanceQueryOptions("2026-01-01", "2026-01-31")),
		).toEqual({ products: [] });
		expect(
			await fetchQ(
				paymentMethodPerformanceQueryOptions("2026-01-01", "2026-01-31"),
			),
		).toEqual([]);
	});

	it("dashboard summary: products 404 gives empty total, other errors surface", async () => {
		m.reportsDashboardSummaryGet.mockResolvedValue(envelope({}));
		m.productsGet.mockRejectedValueOnce(notFound());
		expect(
			(await fetchQ(dashboardSummaryQueryOptions("2026-01-01", "2026-01-31")))
				.total_products,
		).toBeUndefined();

		m.productsGet.mockResolvedValueOnce(envelope([{ id: "p1" }, { id: "p2" }]));
		expect(
			(await fetchQ(dashboardSummaryQueryOptions("2026-01-01", "2026-01-31")))
				.total_products,
		).toBe(2);

		m.productsGet.mockRejectedValueOnce(
			new HttpError("500", { status: 500 } as never),
		);
		await expect(
			fetchQ(dashboardSummaryQueryOptions("2026-01-01", "2026-01-31")),
		).rejects.toThrow("500");
	});
});

describe("order detail and checkout responses", () => {
	it("order detail maps camelCase totals", async () => {
		m.ordersIdGet.mockResolvedValue(
			envelope({
				id: "o1",
				status: "open",
				grossTotal: 36000,
				discountAmount: 0,
				netTotal: 36000,
			}),
		);
		expect(await fetchQ(orderDetailQueryOptions("o1"))).toMatchObject({
			gross_total: 36000,
			net_total: 36000,
			discount_amount: 0,
		});
	});

	it("order detail 404 rejects", async () => {
		m.ordersIdGet.mockRejectedValue(notFound());
		await expect(fetchQ(orderDetailQueryOptions("x"))).rejects.toThrow("404");
	});
});
