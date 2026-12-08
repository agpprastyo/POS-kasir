import { Activity, CreditCard, DollarSign, Users } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

interface DashboardStatsProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	summary: any;
	isLoading: boolean;
	formatCurrency: (value: number) => string;
}

const statConfig = [
	{ key: "revenue", icon: DollarSign },
	{ key: "orders", icon: CreditCard },
	{ key: "cashiers", icon: Users },
	{ key: "products", icon: Activity },
];

export function DashboardStats({
	t,
	summary,
	isLoading,
	formatCurrency,
}: DashboardStatsProps) {
	const stats = [
		{
			...statConfig[0],
			title: t("dashboard.total_revenue"),
			value: formatCurrency(summary?.total_sales ?? 0),
			sub: t("dashboard.stats.today_sales"),
		},
		{
			...statConfig[1],
			title: t("dashboard.total_orders"),
			value: String(summary?.total_orders ?? 0),
			sub: t("dashboard.stats.today_orders"),
		},
		{
			...statConfig[2],
			title: t("dashboard.active_cashiers"),
			value:
				summary?.unique_cashier == null ? "-" : String(summary.unique_cashier),
			sub: t("dashboard.stats.active_today"),
		},
		{
			...statConfig[3],
			title: t("dashboard.total_products"),
			value:
				summary?.total_products == null ? "-" : String(summary.total_products),
			sub: t("dashboard.stats.all_time"),
		},
	];

	return (
		<div className="grid gap-px border border-hairline bg-hairline md:grid-cols-2 lg:grid-cols-4">
			{stats.map(({ key, icon: Icon, title, value, sub }) => (
				<div key={key} className="min-w-0 bg-card p-5">
					<div className="mb-3 flex items-center justify-between gap-2">
						<span className="text-sm font-medium text-muted-foreground">
							{title}
						</span>
						<Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
					</div>
					{isLoading ? (
						<Skeleton className="h-8 w-24" />
					) : (
						<div className="break-words font-mono text-2xl font-bold tracking-tight text-brand">
							{value}
						</div>
					)}
					<p className="mt-1 text-sm text-muted-foreground">{sub}</p>
				</div>
			))}
		</div>
	);
}
