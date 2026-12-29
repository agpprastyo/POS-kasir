import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface DashboardStatsProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	summary: any;
	isLoading: boolean;
	formatCurrency: (value: number) => string;
}

export function DashboardStats({
	t,
	summary,
	isLoading,
	formatCurrency,
}: DashboardStatsProps) {
	const stats = [
		{
			key: "revenue",
			title: t("dashboard.total_revenue"),
			value: formatCurrency(summary?.total_sales ?? 0),
			sub: t("dashboard.stats.today_sales"),
		},
		{
			key: "orders",
			title: t("dashboard.total_orders"),
			value: String(summary?.total_orders ?? 0),
			sub: t("dashboard.stats.today_orders"),
		},
		{
			key: "cashiers",
			title: t("dashboard.active_cashiers"),
			value:
				summary?.unique_cashier == null ? "-" : String(summary.unique_cashier),
			sub: t("dashboard.stats.active_today"),
		},
		{
			key: "products",
			title: t("dashboard.total_products"),
			value:
				summary?.total_products == null ? "-" : String(summary.total_products),
			sub: t("dashboard.stats.all_time"),
		},
	];

	return (
		<div className="grid grid-cols-2 gap-px border border-hairline bg-hairline lg:grid-cols-4">
			{stats.map(({ key, title, value, sub }, index) => (
				<div
					key={key}
					className={cn(
						"min-w-0 bg-card p-4 sm:p-5",
						index === 0 && "col-span-2 lg:col-span-1",
					)}
				>
					<p className="text-sm font-medium text-muted-foreground">{title}</p>
					{isLoading ? (
						<Skeleton className="mt-2 h-8 w-24" />
					) : (
						<div
							className={cn(
								"mt-2 break-words font-mono text-2xl font-medium tabular-nums",
								index === 0 ? "text-brand" : "text-foreground",
							)}
						>
							{value}
						</div>
					)}
					<p className="mt-1 text-xs text-muted-foreground">{sub}</p>
				</div>
			))}
		</div>
	);
}
