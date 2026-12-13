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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { CashierDetailView } from "@/lib/api/adapters";
import { axisProps, gridProps, SERIES, tooltipStyle } from "@/lib/chart-theme";
import { formatDateTime, formatNumber } from "@/lib/utils";

interface CashierDetailReportProps {
	data: CashierDetailView | undefined;
	isLoading: boolean;
	formatCurrency: (value: number) => string;
	formatDate: (date: string) => string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function CashierDetailReport({
	data,
	isLoading,
	formatCurrency,
	formatDate,
	t,
}: CashierDetailReportProps) {
	const daily = data?.daily ?? [];
	const hourly = data?.hourly ?? [];
	const shifts = data?.shifts ?? [];
	const totalOrders = daily.reduce((a, r) => a + r.order_count, 0);
	const totalSales = daily.reduce((a, r) => a + r.total_sales, 0);
	const stats = [
		{
			label: t("reports.performance.sales"),
			value: formatCurrency(totalSales),
		},
		{ label: t("reports.performance.orders"), value: String(totalOrders) },
		{
			label: t("reports.performance.avg_order"),
			value: formatCurrency(
				totalOrders ? Math.round(totalSales / totalOrders) : 0,
			),
		},
	];
	return (
		<div className="flex flex-col gap-4">
			<div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
				{stats.map((s) => (
					<Card key={s.label} className="border-0">
						<CardHeader>
							<CardTitle className="text-sm text-muted-foreground">
								{s.label}
							</CardTitle>
						</CardHeader>
						<CardContent className="text-2xl font-bold">{s.value}</CardContent>
					</Card>
				))}
			</div>
			<div className="grid gap-4 grid-cols-1 lg:grid-cols-7">
				<Card className="col-span-1 min-w-0 lg:col-span-4 border-0">
					<CardHeader>
						<CardTitle>{t("reports.cashier_detail.daily_trend")}</CardTitle>
					</CardHeader>
					<CardContent className="pl-2">
						{isLoading ? (
							<Skeleton className="h-[300px] w-full rounded-sharp" />
						) : (
							<div className="h-[300px] w-full">
								<ResponsiveContainer width="100%" height="100%">
									<BarChart data={daily}>
										<CartesianGrid {...gridProps} />
										<XAxis
											{...axisProps}
											dataKey="date"
											tickFormatter={(value) => formatDate(value)}
										/>
										<YAxis
											{...axisProps}
											axisLine={false}
											tickFormatter={(value) =>
												`Rp${formatNumber(value / 1000)}k`
											}
										/>
										<Tooltip
											{...tooltipStyle}
											cursor={{ fill: "var(--pressed)" }}
											// biome-ignore lint/suspicious/noExplicitAny: legacy any
											formatter={(value: any) =>
												formatCurrency(Number(value || 0))
											}
											labelFormatter={(label) => formatDate(label)}
										/>
										<Legend iconType="square" />
										<Bar
											dataKey="total_sales"
											fill={SERIES[0]}
											name={t("reports.performance.sales")}
										/>
									</BarChart>
								</ResponsiveContainer>
							</div>
						)}
					</CardContent>
				</Card>
				<Card className="col-span-1 min-w-0 lg:col-span-3 border-0">
					<CardHeader>
						<CardTitle>{t("reports.cashier_detail.busiest_hours")}</CardTitle>
					</CardHeader>
					<CardContent className="pl-2">
						{isLoading ? (
							<Skeleton className="h-[300px] w-full rounded-sharp" />
						) : (
							<div className="h-[300px] w-full">
								<ResponsiveContainer width="100%" height="100%">
									<BarChart data={hourly}>
										<CartesianGrid {...gridProps} />
										<XAxis {...axisProps} dataKey="label" />
										<YAxis {...axisProps} axisLine={false} />
										<Tooltip
											{...tooltipStyle}
											cursor={{ fill: "var(--pressed)" }}
										/>
										<Legend iconType="square" />
										<Bar
											dataKey="order_count"
											fill={SERIES[1]}
											name={t("reports.performance.orders")}
										/>
									</BarChart>
								</ResponsiveContainer>
							</div>
						)}
					</CardContent>
				</Card>
			</div>
			<Card className="border-0">
				<CardHeader>
					<CardTitle>{t("reports.cashier_detail.shifts")}</CardTitle>
				</CardHeader>
				<CardContent>
					{isLoading ? (
						<div className="space-y-2">
							<Skeleton className="h-10 w-full rounded-sharp" />
							<Skeleton className="h-10 w-full rounded-sharp" />
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>{t("reports.cashier_detail.start")}</TableHead>
									<TableHead>{t("reports.cashier_detail.end")}</TableHead>
									<TableHead>{t("reports.shifts.status")}</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.orders")}
									</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.sales")}
									</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.cash_difference")}
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{shifts.map((shift) => (
									<TableRow key={shift.shift_id} className="hover:bg-muted/50">
										<TableCell>
											{shift.start_time
												? formatDateTime(shift.start_time)
												: "-"}
										</TableCell>
										<TableCell>
											{shift.end_time ? formatDateTime(shift.end_time) : "-"}
										</TableCell>
										<TableCell>{shift.status}</TableCell>
										<TableCell className="text-right">
											{shift.order_count ?? 0}
										</TableCell>
										<TableCell className="text-right">
											{formatCurrency(shift.total_sales ?? 0)}
										</TableCell>
										<TableCell className="text-right">
											{shift.cash_difference == null
												? "-"
												: formatCurrency(shift.cash_difference)}
										</TableCell>
									</TableRow>
								))}
								{shifts.length === 0 && (
									<TableRow>
										<TableCell
											colSpan={6}
											className="text-center text-muted-foreground"
										>
											{t("common.no_data")}
										</TableCell>
									</TableRow>
								)}
							</TableBody>
						</Table>
					)}
				</CardContent>
			</Card>
		</div>
	);
}
