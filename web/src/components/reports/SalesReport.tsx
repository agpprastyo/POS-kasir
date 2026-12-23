import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { BarChart } from "@/components/ui/charts";
import { Skeleton } from "@/components/ui/skeleton";
import { SERIES } from "@/lib/chart-theme";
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
		<Card className="border-0">
			<CardHeader className="flex flex-row items-center justify-between">
				<div>
					<CardTitle>{t("reports.sales.title")}</CardTitle>
					<CardDescription>{t("reports.sales.description")}</CardDescription>
				</div>
				<Button
					variant="outline"
					size="sm"
					onClick={onExport}
					className="rounded-sharp"
				>
					<Download className="mr-2 h-4 w-4" /> {t("reports.export_csv")}
				</Button>
			</CardHeader>
			<CardContent className="pl-2">
				{isLoading ? (
					<Skeleton className="h-[400px] w-full rounded-sharp" />
				) : (
					<BarChart
						data={data}
						xKey="date"
						series={[
							{
								key: "total_sales",
								name: t("reports.sales.revenue"),
								fill: SERIES[0],
							},
							{
								key: "order_count",
								name: t("reports.sales.orders"),
								fill: SERIES[1],
								format: formatNumber,
							},
						]}
						height={400}
						formatX={formatDate}
						formatY={(v) => `Rp${formatNumber(v / 1000)}k`}
						formatValue={formatCurrency}
					/>
				)}
			</CardContent>
		</Card>
	);
}
