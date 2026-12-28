import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
	ArrowDown,
	ArrowUp,
	EyeOff,
	Maximize2,
	Minimize2,
	Plus,
	RotateCcw,
	SlidersHorizontal,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { DashboardPaymentChart } from "@/components/dashboard/DashboardPaymentChart";
import { DashboardQuickActions } from "@/components/dashboard/DashboardQuickActions";
import { DashboardSalesChart } from "@/components/dashboard/DashboardSalesChart";
import { DashboardStats } from "@/components/dashboard/DashboardStats";
import { DashboardTopProducts } from "@/components/dashboard/DashboardTopProducts";
import {
	type DashboardWidgetConfig,
	type DashboardWidgetId,
	loadDashboardLayout,
	moveWidget,
	resetDashboardLayout,
	saveDashboardLayout,
	setWidgetVisibility,
	toggleWidgetSize,
} from "@/components/dashboard/dashboardLayout";
import { Button } from "@/components/ui/button";
import { useDateRange } from "@/context/DateRangeContext";
import { meQueryOptions } from "@/lib/api/query/auth";
import {
	useDashboardSummaryQuery,
	usePaymentMethodPerformanceQuery,
	useProductPerformanceQuery,
	useSalesReportQuery,
} from "@/lib/api/query/reports";
import { canAccessRoute } from "@/lib/auth/permissions";
import { guardRoute } from "@/lib/auth/route-guard";
import { formatDate, formatRupiah } from "@/lib/utils";

export const Route = createFileRoute("/$locale/_dashboard/")({
	beforeLoad: guardRoute("/$locale"),
	component: DashboardIndex,
	loader: ({ context: { queryClient } }) =>
		queryClient.ensureQueryData(meQueryOptions()),
});

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
	stats: "KPI",
	sales_chart: "Grafik Penjualan",
	top_products: "Produk Terlaris",
	payment_chart: "Metode Bayar",
	quick_actions: "Aksi Cepat",
};

function DashboardIndex() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	const user = queryClient.getQueryData(meQueryOptions().queryKey) as any;

	const {
		dateRange: { start: startDate, end: endDate },
		setStartDate,
		setEndDate,
	} = useDateRange();

	// Reports endpoints are manager+ (`api/src/routes/reports.ts`); cashier gets no widgets and no calls.
	const canViewReports = canAccessRoute(user, "/$locale/reports");

	const [editing, setEditing] = useState(false);
	const [layout, setLayout] = useState<DashboardWidgetConfig[]>(() =>
		loadDashboardLayout(user?.id),
	);

	const updateLayout = (next: DashboardWidgetConfig[]) => {
		setLayout(next);
		saveDashboardLayout(next, user?.id);
	};

	const { data: summary, isLoading: isLoadingSummary } =
		useDashboardSummaryQuery(startDate, endDate);
	const { data: salesData, isLoading: isLoadingSales } = useSalesReportQuery(
		startDate,
		endDate,
	);
	const { data: productsData, isLoading: isLoadingProducts } =
		useProductPerformanceQuery(startDate, endDate);
	const { data: paymentsData, isLoading: isLoadingPayments } =
		usePaymentMethodPerformanceQuery(startDate, endDate);

	const topProducts = productsData?.products?.slice(0, 5) || [];

	const allowedWidgets = layout.filter((w) =>
		w.id === "quick_actions" ? true : canViewReports,
	);
	const visibleWidgets = allowedWidgets.filter((w) => w.visible);
	const hiddenWidgets = allowedWidgets.filter((w) => !w.visible);

	const renderWidget = (id: DashboardWidgetId) => {
		switch (id) {
			case "stats":
				return (
					<DashboardStats
						t={t}
						summary={summary}
						isLoading={isLoadingSummary}
						formatCurrency={formatRupiah}
					/>
				);
			case "sales_chart":
				return (
					<DashboardSalesChart
						t={t}
						isLoading={isLoadingSales}
						salesData={salesData}
						paymentsData={paymentsData}
						formatCurrency={formatRupiah}
						formatDate={formatDate}
					/>
				);
			case "top_products":
				return (
					<DashboardTopProducts
						t={t}
						isLoading={isLoadingProducts}
						topProducts={topProducts}
						formatCurrency={formatRupiah}
					/>
				);
			case "payment_chart":
				return (
					<DashboardPaymentChart
						t={t}
						isLoading={isLoadingPayments}
						salesData={salesData}
						paymentsData={paymentsData}
						formatCurrency={formatRupiah}
						formatDate={formatDate}
					/>
				);
			case "quick_actions":
				return <DashboardQuickActions t={t} user={user} />;
		}
	};

	return (
		<div className="flex flex-col gap-6">
			<DashboardHeader
				t={t}
				username={user?.username || "User"}
				startDate={startDate}
				endDate={endDate}
				onDateChange={({ from, to }) => {
					setStartDate(from);
					setEndDate(to);
				}}
			/>

			<div className="flex flex-wrap items-center justify-end gap-2">
				{editing && (
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => updateLayout(resetDashboardLayout(user?.id))}
					>
						<RotateCcw className="mr-2 h-4 w-4" />
						{t("dashboard.reset_layout", {
							defaultValue: "Kembalikan Default",
						})}
					</Button>
				)}
				<Button
					type="button"
					variant={editing ? "default" : "outline"}
					size="sm"
					onClick={() => setEditing((v) => !v)}
				>
					<SlidersHorizontal className="mr-2 h-4 w-4" />
					{editing
						? t("common.done", { defaultValue: "Selesai" })
						: t("dashboard.customize", { defaultValue: "Atur Dashboard" })}
				</Button>
			</div>

			{editing && hiddenWidgets.length > 0 && (
				<div className="flex flex-wrap items-center gap-2 rounded-sharp border bg-card p-3">
					<span className="text-xs text-muted-foreground">
						{t("dashboard.hidden_widgets", {
							defaultValue: "Widget tersembunyi:",
						})}
					</span>
					{hiddenWidgets.map((w) => (
						<Button
							key={w.id}
							type="button"
							variant="outline"
							size="sm"
							onClick={() =>
								updateLayout(setWidgetVisibility(layout, w.id, true))
							}
						>
							<Plus className="mr-1 h-3.5 w-3.5" />
							{WIDGET_LABELS[w.id]}
						</Button>
					))}
				</div>
			)}

			<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
				{visibleWidgets.map((w, idx) => (
					<div
						key={w.id}
						className={
							w.size === "full" ? "col-span-1 lg:col-span-2" : "col-span-1"
						}
					>
						{editing && (
							<div className="mb-2 flex items-center justify-between gap-2 rounded-sharp border bg-muted/40 px-2 py-1">
								<span className="text-xs font-medium">
									{WIDGET_LABELS[w.id]}
								</span>
								<div className="flex items-center gap-1">
									<Button
										type="button"
										variant="ghost"
										size="icon"
										className="h-7 w-7"
										aria-label={`Move ${WIDGET_LABELS[w.id]} up`}
										disabled={idx === 0}
										onClick={() => updateLayout(moveWidget(layout, w.id, "up"))}
									>
										<ArrowUp className="h-3.5 w-3.5" />
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="icon"
										className="h-7 w-7"
										aria-label={`Move ${WIDGET_LABELS[w.id]} down`}
										disabled={idx === visibleWidgets.length - 1}
										onClick={() =>
											updateLayout(moveWidget(layout, w.id, "down"))
										}
									>
										<ArrowDown className="h-3.5 w-3.5" />
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="icon"
										className="h-7 w-7"
										aria-label={`Resize ${WIDGET_LABELS[w.id]}`}
										onClick={() => updateLayout(toggleWidgetSize(layout, w.id))}
									>
										{w.size === "full" ? (
											<Minimize2 className="h-3.5 w-3.5" />
										) : (
											<Maximize2 className="h-3.5 w-3.5" />
										)}
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="icon"
										className="h-7 w-7"
										aria-label={`Hide ${WIDGET_LABELS[w.id]}`}
										onClick={() =>
											updateLayout(setWidgetVisibility(layout, w.id, false))
										}
									>
										<EyeOff className="h-3.5 w-3.5" />
									</Button>
								</div>
							</div>
						)}
						{renderWidget(w.id)}
					</div>
				))}
			</div>
		</div>
	);
}
