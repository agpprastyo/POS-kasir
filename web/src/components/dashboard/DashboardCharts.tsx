/**
 * DashboardCharts.tsx
 *
 * Komponen ini sengaja dipisah dari dashboard index agar Recharts (~440 KB)
 * di-lazy load dan tidak masuk initial bundle.
 *
 * Di-import via: const DashboardCharts = lazy(() => import('@/components/dashboard/DashboardCharts'))
 */

import { useTranslation } from "react-i18next";
import {
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	Legend,
	Pie,
	PieChart,
	Tooltip as RechartsTooltip,
	ResponsiveContainer,
	XAxis,
	YAxis,
} from "recharts";

// Series colors come from the token bridge in styles.css (--chart-1..5 = accent, ink, success, danger, warning),
// plus `control` (>= 3:1 on every surface, design/contrast.py). Text never uses these: labels and legend are `ink`.
// ponytail: 6 series; a 7th payment method repeats a color (legend and tooltip still name it). Add a series token then.
const COLORS = [
	"var(--chart-1)",
	"var(--chart-2)",
	"var(--chart-3)",
	"var(--chart-4)",
	"var(--chart-5)",
	"var(--control)",
];

const tooltipStyle = {
	contentStyle: {
		background: "var(--card)",
		border: "1px solid var(--hairline)",
		borderRadius: 0,
		color: "var(--ink)",
		fontFamily: "var(--font-mono)",
		fontSize: 12,
	},
	labelStyle: { color: "var(--ink)" },
	itemStyle: { color: "var(--ink)" },
};

const axisProps = {
	stroke: "var(--ink-2)",
	fontSize: 12,
	fontFamily: "var(--font-mono)",
	tickLine: false,
	axisLine: { stroke: "var(--hairline)" },
} as const;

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
	const payments = Array.isArray(paymentsData) ? paymentsData : [];

	if (chartType === "bar") {
		return (
			<ResponsiveContainer width="100%" height={350}>
				<BarChart data={sales} margin={{ right: 24 }}>
					<CartesianGrid vertical={false} stroke="var(--hairline)" />
					<XAxis
						dataKey="date"
						minTickGap={48}
						{...axisProps}
						tickFormatter={(value) => formatDate(value)}
					/>
					<YAxis
						{...axisProps}
						axisLine={false}
						width={72}
						tickFormatter={(value) => `Rp${(value / 1000).toLocaleString()}k`}
					/>
					<RechartsTooltip
						{...tooltipStyle}
						cursor={{ fill: "var(--pressed)" }}
						// biome-ignore lint/suspicious/noExplicitAny: legacy any
						formatter={(value: any) => formatCurrency(Number(value || 0))}
						labelFormatter={(label) => formatDate(label)}
					/>
					<Bar
						dataKey="total_sales"
						fill="var(--chart-1)"
						name={t("reports.sales.revenue")}
					/>
				</BarChart>
			</ResponsiveContainer>
		);
	}

	// chartType === 'pie'
	return (
		<ResponsiveContainer width="100%" height={300}>
			<PieChart>
				<Pie
					data={payments}
					cx="50%"
					cy="50%"
					innerRadius={60}
					outerRadius={100}
					fill="var(--chart-1)"
					stroke="var(--card)"
					paddingAngle={2}
					dataKey="order_count"
					nameKey="payment_method_name"
					// biome-ignore lint/suspicious/noExplicitAny: legacy any
					label={({ x, y, textAnchor, percent }: any) => (
						<text
							x={x}
							y={y}
							textAnchor={textAnchor}
							dominantBaseline="central"
							fill="var(--ink)"
							fontFamily="var(--font-mono)"
							fontSize={12}
						>
							{`${((percent || 0) * 100).toFixed(0)}%`}
						</text>
					)}
				>
					{payments.map((_entry, index) => (
						<Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
					))}
				</Pie>
				<RechartsTooltip {...tooltipStyle} />
				<Legend
					verticalAlign="bottom"
					height={36}
					iconType="square"
					formatter={(value) => (
						<span className="text-foreground">{value}</span>
					)}
				/>
			</PieChart>
		</ResponsiveContainer>
	);
}
