import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
	AlertTriangle,
	BarChart3,
	Clock,
	Gauge,
	Package,
	PackageSearch,
	Percent,
	TrendingUp,
	Users,
	Wallet,
	XCircle,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CancellationReport } from "@/components/reports/CancellationReport";
import { EmployeeMetricsReport } from "@/components/reports/EmployeeMetricsReport";
import { MarginAnalysisReport } from "@/components/reports/MarginAnalysisReport";
import { PerformanceReport } from "@/components/reports/PerformanceReport";
import { ProductsReport } from "@/components/reports/ProductsReport";
import { ProfitReport } from "@/components/reports/ProfitReport";
import { PromotionsReport } from "@/components/reports/PromotionsReport";
import { ReportsHeader } from "@/components/reports/ReportsHeader";
import { SalesReport } from "@/components/reports/SalesReport";
import { ShiftReport } from "@/components/reports/ShiftReport";
import { StockForecastReport } from "@/components/reports/StockForecastReport";
import { StockReport } from "@/components/reports/StockReport";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDateRange } from "@/context/DateRangeContext";
import {
	useCancellationReportsQuery,
	useCashierPerformanceQuery,
	useEmployeeMetricsReportQuery,
	useLowStockReportQuery,
	useMarginAnalysisReportQuery,
	usePaymentMethodPerformanceQuery,
	useProductPerformanceQuery,
	useProductProfitReportsQuery,
	useProfitSummaryQuery,
	usePromotionsReportQuery,
	useSalesReportQuery,
	useShiftSummaryReportQuery,
	useStockForecastReportQuery,
} from "@/lib/api/query/reports";
import { guardRoute } from "@/lib/auth/route-guard";
import { optEnumSearch } from "@/lib/searchParams";
import { formatDate, formatRupiah } from "@/lib/utils";

const TABS = [
	"sales",
	"profit",
	"products",
	"performance",
	"cancellations",
	"low-stock",
	"promotions",
	"shifts",
	"employees",
	"stock-forecast",
	"margin-analysis",
] as const;

export const Route = createFileRoute("/$locale/_dashboard/reports")({
	beforeLoad: guardRoute("/$locale/reports"),
	validateSearch: (search): { tab?: (typeof TABS)[number] } => ({
		tab: optEnumSearch(search.tab, TABS),
	}),
	component: ReportsPage,
});

function ReportsPage() {
	const { t } = useTranslation();
	const navigate = useNavigate({ from: Route.fullPath });
	const { tab } = Route.useSearch();
	const activeTab = tab ?? "sales";

	const { dateRange, setDateRange } = useDateRange();

	const {
		data: salesData,
		isLoading: isLoadingSales,
		isAllowed: canViewSales,
	} = useSalesReportQuery(dateRange.start, dateRange.end);
	const {
		data: productsData,
		isLoading: isLoadingProducts,
		isAllowed: canViewProducts,
	} = useProductPerformanceQuery(dateRange.start, dateRange.end);
	const {
		data: paymentsData,
		isLoading: isLoadingPayments,
		isAllowed: canViewPayments,
	} = usePaymentMethodPerformanceQuery(dateRange.start, dateRange.end);
	const {
		data: cashierData,
		isLoading: isLoadingCashier,
		isAllowed: canViewCashier,
	} = useCashierPerformanceQuery(dateRange.start, dateRange.end);
	const {
		data: cancellationData,
		isLoading: isLoadingCancellation,
		isAllowed: canViewCancellation,
	} = useCancellationReportsQuery(dateRange.start, dateRange.end);
	const {
		data: profitSummaryData,
		isLoading: isLoadingProfitSummary,
		isAllowed: canViewProfit,
	} = useProfitSummaryQuery(dateRange.start, dateRange.end);
	const { data: productProfitsData, isLoading: isLoadingProductProfits } =
		useProductProfitReportsQuery(dateRange.start, dateRange.end);

	const {
		data: lowStockData,
		isLoading: isLoadingLowStock,
		isAllowed: canViewLowStock,
	} = useLowStockReportQuery(5);
	const {
		data: promotionsData,
		isLoading: isLoadingPromotions,
		isAllowed: canViewPromotions,
	} = usePromotionsReportQuery(dateRange.start, dateRange.end);
	const {
		data: shiftData,
		isLoading: isLoadingShift,
		isAllowed: canViewShift,
	} = useShiftSummaryReportQuery(dateRange.start, dateRange.end);
	const [commissionRate, setCommissionRate] = useState(0);
	const [salesTarget, setSalesTarget] = useState(0);
	const {
		data: employeeData,
		isLoading: isLoadingEmployees,
		isAllowed: canViewEmployees,
	} = useEmployeeMetricsReportQuery(
		dateRange.start,
		dateRange.end,
		commissionRate,
		salesTarget,
	);
	const [windowDays, setWindowDays] = useState(30);
	const [targetDays, setTargetDays] = useState(14);
	const {
		data: forecastData,
		isLoading: isLoadingForecast,
		isAllowed: canViewForecast,
	} = useStockForecastReportQuery(windowDays, targetDays);
	const [minMarginPercent, setMinMarginPercent] = useState(20);
	const [targetMarginPercent, setTargetMarginPercent] = useState(30);
	const {
		data: marginData,
		isLoading: isLoadingMargin,
		isAllowed: canViewMargin,
	} = useMarginAnalysisReportQuery(minMarginPercent, targetMarginPercent);

	const canViewPerformance = canViewPayments || canViewCashier;

	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	const exportToCSV = (data: any[], filename: string, headers: string[]) => {
		if (!data || data.length === 0) return;
		const csvRows = [];
		csvRows.push(headers.join(","));
		for (const row of data) {
			const values = headers.map((header) => {
				const value = row[header];
				return typeof value === "string"
					? `"${value.replace(/"/g, '""')}"`
					: value;
			});
			csvRows.push(values.join(","));
		}
		const csvString = csvRows.join("\n");
		const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.setAttribute("href", url);
		link.setAttribute("download", `${filename}.csv`);
		link.style.visibility = "hidden";
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
	};

	const handleDateChange = (type: "start" | "end", value: string) => {
		setDateRange((prev) => ({
			...prev,
			[type]: value,
		}));
	};

	return (
		<div className="flex flex-col gap-4 ">
			<ReportsHeader
				dateRange={dateRange}
				onDateChange={handleDateChange}
				t={t}
			/>

			<Tabs
				value={activeTab}
				onValueChange={(val) =>
					navigate({
						search: (prev) => ({
							...prev,
							tab: val === "sales" ? undefined : (val as (typeof TABS)[number]),
						}),
						replace: true,
					})
				}
				className="space-y-4"
			>
				<TabsList className="w-full md:w-fit">
					{canViewSales && (
						<TabsTrigger value="sales">
							<TrendingUp />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("reports.tabs.sales")}
							</span>
						</TabsTrigger>
					)}
					{canViewProfit && (
						<TabsTrigger value="profit">
							<Wallet />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("reports.tabs.profit")}
							</span>
						</TabsTrigger>
					)}
					{canViewProducts && (
						<TabsTrigger value="products">
							<Package />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("reports.tabs.products")}
							</span>
						</TabsTrigger>
					)}
					{canViewPerformance && (
						<TabsTrigger value="performance">
							<Gauge />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("reports.tabs.performance")}
							</span>
						</TabsTrigger>
					)}
					{canViewCancellation && (
						<TabsTrigger value="cancellations">
							<XCircle />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("reports.tabs.cancellations")}
							</span>
						</TabsTrigger>
					)}
					{canViewLowStock && (
						<TabsTrigger value="low-stock">
							<AlertTriangle />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("reports.tabs.low_stock") || "Low Stock"}
							</span>
						</TabsTrigger>
					)}
					{canViewPromotions && (
						<TabsTrigger value="promotions">
							<Percent />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("reports.tabs.promotions") || "Promotions"}
							</span>
						</TabsTrigger>
					)}
					{canViewShift && (
						<TabsTrigger value="shifts">
							<Clock />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("reports.tabs.shifts") || "Shifts"}
							</span>
						</TabsTrigger>
					)}
					{canViewEmployees && (
						<TabsTrigger value="employees">
							<Users />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								Karyawan
							</span>
						</TabsTrigger>
					)}
					{canViewForecast && (
						<TabsTrigger value="stock-forecast">
							<PackageSearch />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								Prediksi Stok
							</span>
						</TabsTrigger>
					)}
					{canViewMargin && (
						<TabsTrigger value="margin-analysis">
							<BarChart3 />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								Analisis Margin
							</span>
						</TabsTrigger>
					)}
				</TabsList>

				{canViewSales && (
					<TabsContent value="sales" className="space-y-4">
						<SalesReport
							data={salesData || []}
							isLoading={isLoadingSales}
							onExport={() =>
								exportToCSV(salesData || [], "sales_report", [
									"date",
									"total_sales",
									"order_count",
								])
							}
							formatCurrency={formatRupiah}
							formatDate={formatDate}
							t={t}
						/>
					</TabsContent>
				)}

				{canViewProfit && (
					<TabsContent value="profit" className="space-y-4">
						<ProfitReport
							profitSummaryData={profitSummaryData || []}
							productProfitsData={productProfitsData}
							isLoadingSummary={isLoadingProfitSummary}
							isLoadingProducts={isLoadingProductProfits}
							formatCurrency={formatRupiah}
							formatDate={formatDate}
							t={t}
						/>
					</TabsContent>
				)}

				{canViewProducts && (
					<TabsContent value="products" className="space-y-4">
						<ProductsReport
							data={productsData}
							isLoading={isLoadingProducts}
							formatCurrency={formatRupiah}
							t={t}
						/>
					</TabsContent>
				)}

				{canViewPerformance && (
					<TabsContent value="performance" className="space-y-4">
						<PerformanceReport
							paymentsData={paymentsData || []}
							cashierData={cashierData || []}
							isLoadingPayments={isLoadingPayments}
							isLoadingCashier={isLoadingCashier}
							formatCurrency={formatRupiah}
							t={t}
						/>
					</TabsContent>
				)}

				{canViewCancellation && (
					<TabsContent value="cancellations" className="space-y-4">
						<CancellationReport
							data={cancellationData || []}
							isLoading={isLoadingCancellation}
							t={t}
						/>
					</TabsContent>
				)}

				{canViewLowStock && (
					<TabsContent value="low-stock" className="space-y-4">
						<StockReport
							data={lowStockData || []}
							isLoading={isLoadingLowStock}
							onExport={() =>
								exportToCSV(lowStockData || [], "low_stock_report", [
									"product_name",
									"stock",
								])
							}
							t={t}
						/>
					</TabsContent>
				)}

				{canViewPromotions && (
					<TabsContent value="promotions" className="space-y-4">
						<PromotionsReport
							data={promotionsData || []}
							isLoading={isLoadingPromotions}
							onExport={() =>
								exportToCSV(promotionsData || [], "promotions_report", [
									"name",
									"discount_type",
								])
							}
							t={t}
						/>
					</TabsContent>
				)}

				{canViewShift && (
					<TabsContent value="shifts" className="space-y-4">
						<ShiftReport
							data={shiftData || []}
							isLoading={isLoadingShift}
							onExport={() =>
								exportToCSV(shiftData || [], "shift_report", [
									"cashier_name",
									"status",
								])
							}
							formatCurrency={formatRupiah}
							t={t}
						/>
					</TabsContent>
				)}

				{canViewEmployees && (
					<TabsContent value="employees" className="space-y-4">
						<EmployeeMetricsReport
							data={employeeData || []}
							isLoading={isLoadingEmployees}
							commissionRate={commissionRate}
							salesTarget={salesTarget}
							onCommissionRateChange={setCommissionRate}
							onSalesTargetChange={setSalesTarget}
							formatCurrency={formatRupiah}
						/>
					</TabsContent>
				)}

				{canViewForecast && (
					<TabsContent value="stock-forecast" className="space-y-4">
						<StockForecastReport
							data={forecastData || []}
							isLoading={isLoadingForecast}
							windowDays={windowDays}
							targetDays={targetDays}
							onWindowDaysChange={setWindowDays}
							onTargetDaysChange={setTargetDays}
						/>
					</TabsContent>
				)}

				{canViewMargin && (
					<TabsContent value="margin-analysis" className="space-y-4">
						<MarginAnalysisReport
							data={marginData || []}
							isLoading={isLoadingMargin}
							minMarginPercent={minMarginPercent}
							targetMarginPercent={targetMarginPercent}
							onMinMarginChange={setMinMarginPercent}
							onTargetMarginChange={setTargetMarginPercent}
							formatCurrency={formatRupiah}
						/>
					</TabsContent>
				)}
			</Tabs>
		</div>
	);
}
