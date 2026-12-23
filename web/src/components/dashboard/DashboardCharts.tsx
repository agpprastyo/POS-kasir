/**
 * DashboardCharts.tsx
 *
 * Komponen ini sengaja dipisah dari dashboard index agar grafik (charts.tsx)
 * di-lazy load dan tidak masuk initial bundle.
 *
 * Di-import via: const DashboardCharts = lazy(() => import('@/components/dashboard/DashboardCharts'))
 */

import { useTranslation } from "react-i18next";
import { BarChart, PieChart } from "@/components/ui/charts";
import { mergeOther, SERIES } from "@/lib/chart-theme";
import { formatNumber } from "@/lib/utils";

interface SalesData {
	date?: string;
	total_sales?: number;
}

interface PaymentData {
	payment_method_name?: string;
	order_count?: number;
}

interface DashboardChartsProps {
	salesData: SalesData[] | undefined;
	paymentsData: PaymentData[] | undefined;
	formatCurrency: (value: number) => string;
	formatDate: (dateString: string) => string;
	chartType: "bar" | "pie";
}

export default function DashboardCharts({
	salesData,
	paymentsData,
	formatCurrency,
	formatDate,
	chartType,
}: DashboardChartsProps) {
	const { t } = useTranslation();
	// API/mock data can be a non-array (object, null); recharts and .map need arrays.
	const sales = Array.isArray(salesData) ? salesData : [];
	const payments = mergeOther(
		Array.isArray(paymentsData) ? paymentsData : [],
		"order_count",
		"payment_method_name",
		t("common.other"),
	);

	if (chartType === "bar")
		return (
			<BarChart
				data={sales}
				xKey="date"
				series={[
					{
						key: "total_sales",
						name: t("reports.sales.revenue"),
						fill: "var(--chart-1)",
					},
				]}
				height={350}
				formatX={formatDate}
				formatY={(v) => `Rp${formatNumber(v / 1000)}k`}
				formatValue={formatCurrency}
				yWidth={72}
				right={24}
				minTickGap={48}
				legend={false}
			/>
		);

	return (
		<PieChart
			data={payments}
			nameKey="payment_method_name"
			valueKey="order_count"
			fills={SERIES}
			height={300}
			innerRadius={60}
			outerRadius={100}
			paddingAngle={2}
			legendHeight={36}
			compact
		/>
	);
}
