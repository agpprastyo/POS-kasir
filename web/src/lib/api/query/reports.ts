import type { ErrorEnvelope } from "@lokakas/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useRBAC } from "@/lib/auth/rbac";
import { productsApi, reportsApi } from "../../api/client";
import {
	asArray,
	emptyOn404,
	toCancellationReport,
	toCashierDetail,
	toCashierPerformance,
	toDashboardSummary,
	toLowStock,
	toPaymentMethodPerformance,
	toProductPerformance,
	toProductProfit,
	toProfitSummary,
	toPromotionsReport,
	toSalesReport,
	toShiftSummary,
	unwrap,
} from "../adapters";
import type { HttpError } from "../http";

export const dashboardSummaryQueryOptions = (
	startDate: string,
	endDate: string,
) =>
	queryOptions<ReturnType<typeof toDashboardSummary>, HttpError<ErrorEnvelope>>(
		{
			queryKey: ["reports", "dashboard-summary", startDate, endDate],
			queryFn: async () => {
				const [res, products] = await Promise.all([
					reportsApi.reportsDashboardSummaryGet(startDate, endDate),
					emptyOn404(productsApi.productsGet(), null),
				]);
				return toDashboardSummary(
					unwrap(res),
					// undefined (shown as "-") when the product list is unavailable (404)
					products ? asArray(unwrap(products)).length : undefined,
				);
			},
			enabled: !!startDate && !!endDate,
		},
	);

export const useDashboardSummaryQuery = (
	startDate: string,
	endDate: string,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/dashboard-summary");
	const defaultOptions = dashboardSummaryQueryOptions(startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const salesReportQueryOptions = (startDate: string, endDate: string) =>
	queryOptions<ReturnType<typeof toSalesReport>, HttpError<ErrorEnvelope>>({
		queryKey: ["reports", "sales", startDate, endDate],
		queryFn: async () => {
			const res = await reportsApi.reportsSalesGet(startDate, endDate);
			return toSalesReport(unwrap(res), startDate, endDate);
		},
		enabled: !!startDate && !!endDate,
	});

export const useSalesReportQuery = (startDate: string, endDate: string) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/sales");
	const defaultOptions = salesReportQueryOptions(startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const productPerformanceQueryOptions = (
	startDate: string,
	endDate: string,
) =>
	queryOptions<
		ReturnType<typeof toProductPerformance>,
		HttpError<ErrorEnvelope>
	>({
		queryKey: ["reports", "products", startDate, endDate],
		queryFn: async () => {
			const res = await emptyOn404(
				reportsApi.reportsProductsGet(startDate, endDate),
				null,
			);
			return toProductPerformance(unwrap(res));
		},
		enabled: !!startDate && !!endDate,
	});

export const useProductPerformanceQuery = (
	startDate: string,
	endDate: string,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/products");
	const defaultOptions = productPerformanceQueryOptions(startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const paymentMethodPerformanceQueryOptions = (
	startDate: string,
	endDate: string,
) =>
	queryOptions<
		ReturnType<typeof toPaymentMethodPerformance>,
		HttpError<ErrorEnvelope>
	>({
		queryKey: ["reports", "payment-methods", startDate, endDate],
		queryFn: async () => {
			const res = await emptyOn404(
				reportsApi.reportsPaymentMethodsGet(startDate, endDate),
				null,
			);
			return toPaymentMethodPerformance(unwrap(res));
		},
		enabled: !!startDate && !!endDate,
	});

export const usePaymentMethodPerformanceQuery = (
	startDate: string,
	endDate: string,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/payment-methods");
	const defaultOptions = paymentMethodPerformanceQueryOptions(
		startDate,
		endDate,
	);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const cashierPerformanceQueryOptions = (
	startDate: string,
	endDate: string,
) =>
	queryOptions<
		ReturnType<typeof toCashierPerformance>,
		HttpError<ErrorEnvelope>
	>({
		queryKey: ["reports", "cashier-performance", startDate, endDate],
		queryFn: async () => {
			const res = await emptyOn404(
				reportsApi.reportsCashierPerformanceGet(startDate, endDate),
				null,
			);
			return toCashierPerformance(unwrap(res));
		},
		enabled: !!startDate && !!endDate,
	});

export const useCashierPerformanceQuery = (
	startDate: string,
	endDate: string,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/cashier-performance");
	const defaultOptions = cashierPerformanceQueryOptions(startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const cashierDetailQueryOptions = (
	userId: string,
	startDate: string,
	endDate: string,
) =>
	queryOptions<ReturnType<typeof toCashierDetail>, HttpError<ErrorEnvelope>>({
		queryKey: ["reports", "cashier-detail", userId, startDate, endDate],
		queryFn: async () => {
			const res = await reportsApi.reportsCashierDetailGet(
				userId,
				startDate,
				endDate,
			);
			return toCashierDetail(unwrap(res));
		},
		enabled: !!userId && !!startDate && !!endDate,
	});

export const useCashierDetailQuery = (
	userId: string,
	startDate: string,
	endDate: string,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi(
		"GET",
		"/reports/cashier-performance/{userId}",
	);
	const defaultOptions = cashierDetailQueryOptions(userId, startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const cancellationReportsQueryOptions = (
	startDate: string,
	endDate: string,
) =>
	queryOptions<
		ReturnType<typeof toCancellationReport>,
		HttpError<ErrorEnvelope>
	>({
		queryKey: ["reports", "cancellations", startDate, endDate],
		queryFn: async () => {
			const res = await emptyOn404(
				reportsApi.reportsCancellationsGet(startDate, endDate),
				null,
			);
			return toCancellationReport(unwrap(res));
		},
		enabled: !!startDate && !!endDate,
	});

export const useCancellationReportsQuery = (
	startDate: string,
	endDate: string,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/cancellations");
	const defaultOptions = cancellationReportsQueryOptions(startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const profitSummaryQueryOptions = (startDate: string, endDate: string) =>
	queryOptions<ReturnType<typeof toProfitSummary>, HttpError<ErrorEnvelope>>({
		queryKey: ["reports", "profit-summary", startDate, endDate],
		queryFn: async () => {
			const res = await emptyOn404(
				reportsApi.reportsProfitSummaryGet(startDate, endDate),
				null,
			);
			return toProfitSummary(unwrap(res));
		},
		enabled: !!startDate && !!endDate,
	});

export const useProfitSummaryQuery = (startDate: string, endDate: string) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/profit-summary");
	const defaultOptions = profitSummaryQueryOptions(startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const productProfitReportsQueryOptions = (
	startDate: string,
	endDate: string,
) =>
	queryOptions<ReturnType<typeof toProductProfit>, HttpError<ErrorEnvelope>>({
		queryKey: ["reports", "profit-products", startDate, endDate],
		queryFn: async () => {
			const res = await emptyOn404(
				reportsApi.reportsProfitProductsGet(startDate, endDate),
				null,
			);
			return toProductProfit(unwrap(res));
		},
		enabled: !!startDate && !!endDate,
	});

export const useProductProfitReportsQuery = (
	startDate: string,
	endDate: string,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/profit-products");
	const defaultOptions = productProfitReportsQueryOptions(startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const lowStockReportQueryOptions = (threshold?: number) =>
	queryOptions<ReturnType<typeof toLowStock>, HttpError<ErrorEnvelope>>({
		queryKey: ["reports", "low-stock", threshold],
		queryFn: async () => {
			const res = await reportsApi.reportsLowStockGet(threshold);
			return toLowStock(unwrap(res));
		},
	});

export const useLowStockReportQuery = (threshold?: number) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/low-stock");
	const defaultOptions = lowStockReportQueryOptions(threshold);
	const query = useQuery({
		...defaultOptions,
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const promotionsReportQueryOptions = (
	startDate: string,
	endDate: string,
) =>
	queryOptions<ReturnType<typeof toPromotionsReport>, HttpError<ErrorEnvelope>>(
		{
			queryKey: ["reports", "promotions", startDate, endDate],
			queryFn: async () => {
				const res = await emptyOn404(
					reportsApi.reportsPromotionsGet(startDate, endDate),
					null,
				);
				return toPromotionsReport(unwrap(res));
			},
			enabled: !!startDate && !!endDate,
		},
	);

export const usePromotionsReportQuery = (
	startDate: string,
	endDate: string,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/promotions");
	const defaultOptions = promotionsReportQueryOptions(startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const shiftSummaryReportQueryOptions = (
	startDate: string,
	endDate: string,
) =>
	queryOptions<ReturnType<typeof toShiftSummary>, HttpError<ErrorEnvelope>>({
		queryKey: ["reports", "shift-summary", startDate, endDate],
		queryFn: async () => {
			const res = await emptyOn404(
				reportsApi.reportsShiftSummaryGet(startDate, endDate),
				null,
			);
			return toShiftSummary(unwrap(res));
		},
		enabled: !!startDate && !!endDate,
	});

export const useShiftSummaryReportQuery = (
	startDate: string,
	endDate: string,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/shift-summary");
	const defaultOptions = shiftSummaryReportQueryOptions(startDate, endDate);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export interface EmployeeMetricsRow {
	userId: string;
	cashierName: string;
	shiftCount: number;
	totalMinutes: number;
	orderCount: number;
	totalSales: number;
	commission: number;
	targetAchievement: number;
}

export const useEmployeeMetricsReportQuery = (
	startDate: string,
	endDate: string,
	commissionRate: number,
	salesTarget: number,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/employees");
	const query = useQuery({
		queryKey: [
			"reports",
			"employees",
			startDate,
			endDate,
			commissionRate,
			salesTarget,
		],
		queryFn: async () => {
			const qs = new URLSearchParams({
				startDate,
				endDate,
				commissionRate: String(commissionRate),
				salesTarget: String(salesTarget),
			});
			const res = await fetch(`/api/v1/reports/employees?${qs.toString()}`, {
				credentials: "include",
			});
			if (!res.ok) throw new Error("Failed to load employee report");
			const body = (await res.json()) as { data?: EmployeeMetricsRow[] };
			return body.data ?? [];
		},
		enabled: !!startDate && !!endDate && isAllowed,
	});
	return { ...query, isAllowed };
};

export interface StockForecastRow {
	productId: string;
	name: string;
	stock: number;
	soldQty: number;
	dailySalesRate: number;
	daysOfStockLeft: number | null;
	suggestedRestockQty: number;
	isDeadStock: boolean;
}

export const useStockForecastReportQuery = (
	windowDays: number,
	targetDays: number,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/stock-forecast");
	const query = useQuery({
		queryKey: ["reports", "stock-forecast", windowDays, targetDays],
		queryFn: async () => {
			const qs = new URLSearchParams({
				windowDays: String(windowDays),
				targetDays: String(targetDays),
			});
			const res = await fetch(
				`/api/v1/reports/stock-forecast?${qs.toString()}`,
				{ credentials: "include" },
			);
			if (!res.ok) throw new Error("Failed to load stock forecast");
			const body = (await res.json()) as { data?: StockForecastRow[] };
			return body.data ?? [];
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export interface MarginAnalysisRow {
	productId: string;
	name: string;
	categoryName: string;
	price: number;
	costPrice: number;
	grossProfit: number;
	marginPercent: number;
	isLowMargin: boolean;
	recommendedPrice: number;
}

export const useMarginAnalysisReportQuery = (
	minMarginPercent: number,
	targetMarginPercent: number,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/reports/margin-analysis");
	const query = useQuery({
		queryKey: [
			"reports",
			"margin-analysis",
			minMarginPercent,
			targetMarginPercent,
		],
		queryFn: async () => {
			const qs = new URLSearchParams({
				minMarginPercent: String(minMarginPercent),
				targetMarginPercent: String(targetMarginPercent),
			});
			const res = await fetch(
				`/api/v1/reports/margin-analysis?${qs.toString()}`,
				{ credentials: "include" },
			);
			if (!res.ok) throw new Error("Failed to load margin analysis");
			const body = (await res.json()) as { data?: MarginAnalysisRow[] };
			return body.data ?? [];
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};
