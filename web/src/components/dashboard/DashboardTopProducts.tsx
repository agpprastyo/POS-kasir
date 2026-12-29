import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface DashboardTopProductsProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	isLoading: boolean;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	topProducts: any[];
	formatCurrency: (value: number) => string;
}

export function DashboardTopProducts({
	t,
	isLoading,
	topProducts,
	formatCurrency,
}: DashboardTopProductsProps) {
	return (
		<Card className="col-span-1 flex min-w-0 flex-col border border-hairline ring-0">
			<CardHeader>
				<CardTitle className="text-base font-semibold">
					{t("dashboard.widgets.top_products")}
				</CardTitle>
				<CardDescription>{t("reports.products.description")}</CardDescription>
			</CardHeader>
			<CardContent className="flex-1">
				{isLoading ? (
					<div className="space-y-4">
						<Skeleton className="h-12 w-full" />
						<Skeleton className="h-12 w-full" />
						<Skeleton className="h-12 w-full" />
					</div>
				) : (
					<div className="divide-y divide-hairline">
						{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
						{topProducts.map((product: any, index: number) => (
							<div
								key={index}
								className="flex items-center gap-3 py-3 first:pt-0"
							>
								<div className="flex h-9 w-9 shrink-0 items-center justify-center border border-hairline bg-panel font-mono text-sm font-medium tabular-nums">
									{index + 1}
								</div>
								<div className="min-w-0 space-y-1">
									<p className="truncate text-sm font-medium leading-none">
										{product.product_name}
									</p>
									<p className="font-mono text-sm tabular-nums text-muted-foreground">
										{t("dashboard.units_sold", {
											count: product.total_quantity,
										})}
									</p>
								</div>
								<div className="ml-auto shrink-0 font-mono font-medium tabular-nums">
									{formatCurrency(product.total_revenue ?? 0)}
								</div>
							</div>
						))}
						{topProducts.length === 0 && (
							<div className="text-center text-sm text-muted-foreground py-8">
								{t("common.no_data")}
							</div>
						)}
					</div>
				)}
			</CardContent>
		</Card>
	);
}
