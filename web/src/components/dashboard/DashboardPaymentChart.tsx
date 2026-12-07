import { lazy, Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const DashboardCharts = lazy(() => import("./DashboardCharts"));

interface DashboardPaymentChartProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	isLoading: boolean;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	salesData: any;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	paymentsData: any;
	formatCurrency: (value: number) => string;
	formatDate: (dateString: string) => string;
}

export function DashboardPaymentChart({
	t,
	isLoading,
	salesData,
	paymentsData,
	formatCurrency,
	formatDate,
}: DashboardPaymentChartProps) {
	return (
		<Card className="col-span-1 min-w-0 border border-hairline ring-0 lg:col-span-3">
			<CardHeader>
				<CardTitle className="text-base font-semibold">
					{t("dashboard.widgets.payment_distribution")}
				</CardTitle>
			</CardHeader>
			<CardContent>
				{isLoading ? (
					<Skeleton className="h-[300px] w-full" />
				) : !Array.isArray(paymentsData) || paymentsData.length === 0 ? (
					<div className="flex h-[300px] items-center justify-center text-center text-sm text-muted-foreground">
						{t("common.no_data")}
					</div>
				) : (
					<div className="h-[300px] w-full">
						<Suspense fallback={<Skeleton className="h-[300px] w-full" />}>
							<DashboardCharts
								salesData={salesData}
								paymentsData={paymentsData}
								formatCurrency={formatCurrency}
								formatDate={formatDate}
								chartType="pie"
							/>
						</Suspense>
					</div>
				)}
			</CardContent>
		</Card>
	);
}
