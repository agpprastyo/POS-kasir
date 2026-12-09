import { Download } from "lucide-react";
import {
	Bar,
	BarChart,
	CartesianGrid,
	Legend,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { axisProps, gridProps, SERIES, tooltipStyle } from "@/lib/chart-theme";
import { formatNumber } from "@/lib/utils";

interface SalesReportProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	data: any[];
	isLoading: boolean;
	onExport: () => void;
	formatCurrency: (value: number) => string;
	formatDate: (date: string) => string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function SalesReport({
	data,
	isLoading,
	onExport,
	formatCurrency,
	formatDate,
	t,
}: SalesReportProps) {
	return (
		<Card className="border-0 shadow-sm">
			<CardHeader className="flex flex-row items-center justify-between">
				<div>
					<CardTitle>{t("reports.sales.title")}</CardTitle>
					<CardDescription>{t("reports.sales.description")}</CardDescription>
				</div>
				<Button
					variant="outline"
					size="sm"
					onClick={onExport}
					className="rounded-xl"
				>
					<Download className="mr-2 h-4 w-4" /> {t("reports.export_csv")}
				</Button>
			</CardHeader>
			<CardContent className="pl-2">
				{isLoading ? (
					<Skeleton className="h-[400px] w-full rounded-xl" />
				) : (
					<ResponsiveContainer width="100%" height={400}>
						<BarChart data={data}>
							<CartesianGrid {...gridProps} />
							<XAxis
								{...axisProps}
								dataKey="date"
								tickFormatter={(value) => formatDate(value)}
							/>
							<YAxis
								{...axisProps}
								axisLine={false}
								tickFormatter={(value) => `Rp${formatNumber(value / 1000)}k`}
							/>
							<Tooltip
								{...tooltipStyle}
								cursor={{ fill: "var(--pressed)" }}
								// biome-ignore lint/suspicious/noExplicitAny: legacy any
								formatter={(value: any) => formatCurrency(Number(value || 0))}
								labelFormatter={(label) => formatDate(label)}
							/>
							<Legend iconType="square" />
							<Bar
								dataKey="total_sales"
								fill={SERIES[0]}
								name={t("reports.sales.revenue")}
							/>
							<Bar
								dataKey="order_count"
								fill={SERIES[1]}
								name={t("reports.sales.orders")}
							/>
						</BarChart>
					</ResponsiveContainer>
				)}
			</CardContent>
		</Card>
	);
}
