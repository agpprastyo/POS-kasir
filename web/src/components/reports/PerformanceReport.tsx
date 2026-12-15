import { Link } from "@tanstack/react-router";
import {
	Cell,
	Legend,
	Pie,
	PieChart,
	ResponsiveContainer,
	Tooltip,
} from "recharts";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { mergeOther, SERIES, tooltipStyle } from "@/lib/chart-theme";

interface PerformanceReportProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	paymentsData: any[];
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	cashierData: any[];
	isLoadingPayments: boolean;
	isLoadingCashier: boolean;
	formatCurrency: (value: number) => string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function PerformanceReport({
	paymentsData,
	cashierData,
	isLoadingPayments,
	isLoadingCashier,
	formatCurrency,
	t,
}: PerformanceReportProps) {
	const payments = mergeOther(
		paymentsData || [],
		"order_count",
		"payment_method_name",
		t("common.other"),
	);
	return (
		<div className="grid gap-4 grid-cols-1 lg:grid-cols-7">
			<Card className="col-span-1 min-w-0 lg:col-span-7 border-0">
				<CardHeader>
					<CardTitle>{t("reports.performance.payment_methods")}</CardTitle>
				</CardHeader>
				<CardContent className="pl-2">
					{isLoadingPayments ? (
						<Skeleton className="h-[300px] w-full rounded-sharp" />
					) : (
						<div className="h-[300px] w-full">
							<ResponsiveContainer width="100%" height="100%">
								<PieChart>
									<Pie
										data={payments}
										cx="50%"
										cy="50%"
										labelLine={false}
										// biome-ignore lint/suspicious/noExplicitAny: legacy any
										label={({ name, percent }: any) =>
											`${name} ${((percent || 0) * 100).toFixed(0)}%`
										}
										outerRadius={100}
										fill={SERIES[0]}
										stroke="var(--card)"
										dataKey="order_count"
										nameKey="payment_method_name"
									>
										{payments.map((_entry, index) => (
											<Cell
												key={`cell-${index}`}
												fill={SERIES[index % SERIES.length]}
											/>
										))}
									</Pie>
									<Tooltip {...tooltipStyle} />
									<Legend iconType="square" />
								</PieChart>
							</ResponsiveContainer>
						</div>
					)}
				</CardContent>
			</Card>
			<Card className="col-span-1 min-w-0 lg:col-span-7 border-0">
				<CardHeader>
					<CardTitle>{t("reports.performance.cashier")}</CardTitle>
				</CardHeader>
				<CardContent>
					{isLoadingCashier ? (
						<div className="space-y-2">
							<Skeleton className="h-10 w-full rounded-sharp" />
							<Skeleton className="h-10 w-full rounded-sharp" />
						</div>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>{t("reports.performance.staff")}</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.orders")}
									</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.sales")}
									</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.avg_order")}
									</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.cancelled")}
									</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.refunded")}
									</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.discount")}
									</TableHead>
									<TableHead className="text-right">
										{t("reports.performance.cash_difference")}
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
								{(cashierData || []).map((cashier: any) => (
									<TableRow key={cashier.user_id} className="hover:bg-muted/50">
										<TableCell className="font-medium">
											<div className="flex items-center gap-2">
												<Avatar className="h-7 w-7">
													<AvatarFallback className="text-sm bg-primary/10 text-primary">
														{cashier.username?.substring(0, 2).toUpperCase()}
													</AvatarFallback>
												</Avatar>
												{cashier.user_id ? (
													<Link
														from="/$locale/reports"
														to="/$locale/reports/$userId"
														params={(p) => ({ ...p, userId: cashier.user_id })}
														className="hover:underline"
													>
														{cashier.username}
													</Link>
												) : (
													cashier.username
												)}
											</div>
										</TableCell>
										<TableCell className="text-right">
											{cashier.order_count ?? 0}
										</TableCell>
										<TableCell className="text-right">
											{formatCurrency(cashier.total_sales ?? 0)}
										</TableCell>
										<TableCell className="text-right">
											{formatCurrency(cashier.average_order_value ?? 0)}
										</TableCell>
										<TableCell className="text-right">
											{cashier.cancelled_count ?? 0} (
											{cashier.cancelled_percent ?? 0}%)
										</TableCell>
										<TableCell className="text-right">
											{cashier.refunded_count ?? 0} (
											{cashier.refunded_percent ?? 0}%)
										</TableCell>
										<TableCell className="text-right">
											{formatCurrency(cashier.total_discount ?? 0)}
										</TableCell>
										<TableCell className="text-right">
											{cashier.cash_difference == null
												? "-"
												: formatCurrency(cashier.cash_difference)}
										</TableCell>
									</TableRow>
								))}
								{(!cashierData || cashierData.length === 0) && (
									<TableRow>
										<TableCell
											colSpan={8}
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
