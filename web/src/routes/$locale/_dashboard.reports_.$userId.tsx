import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CashierDetailReport } from "@/components/reports/CashierDetailReport";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { meQueryOptions, useMeQuery } from "@/lib/api/query/auth";
import { useCashierDetailQuery } from "@/lib/api/query/reports";
import { canAccessRoute } from "@/lib/auth/permissions";
import { formatDate, formatRupiah } from "@/lib/utils";

// `reports_` (trailing underscore): sibling of the reports list route, not rendered inside it.
// Admin/manager: any cashier. Cashier: only themselves (path id vs session user), else forbidden.
// The API enforces the same rule server-side; this guard only keeps the page out of reach.
export const Route = createFileRoute("/$locale/_dashboard/reports_/$userId")({
	beforeLoad: async ({ context, params }) => {
		const user = await context.queryClient.ensureQueryData(meQueryOptions());
		const allowed =
			canAccessRoute(user?.role, "/$locale/reports/$userId") &&
			(user?.role !== "cashier" || params.userId === user?.id);
		if (!allowed) {
			throw redirect({
				to: "/$locale/forbidden",
				params: { locale: params.locale },
				replace: true,
			});
		}
	},
	component: CashierDetailPage,
});

function CashierDetailPage() {
	const { t } = useTranslation();
	const { userId, locale } = Route.useParams() as {
		userId: string;
		locale: string;
	};
	const { data: me } = useMeQuery();
	// Default: today in the app timezone (Asia/Jakarta), same as the reports list.
	const [dateRange, setDateRange] = useState(() => {
		const today = new Date().toLocaleDateString("en-CA", {
			timeZone: "Asia/Jakarta",
		});
		return { start: today, end: today };
	});
	const { data, isLoading, isError } = useCashierDetailQuery(
		userId,
		dateRange.start,
		dateRange.end,
	);
	const isCashier = me?.role === "cashier";
	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
				<div className="flex items-center gap-3">
					<Button variant="outline" size="sm" className="rounded-sharp" asChild>
						{isCashier ? (
							<Link to="/$locale" params={{ locale }}>
								<ArrowLeft className="mr-2 h-4 w-4" />
								{t("reports.cashier_detail.back")}
							</Link>
						) : (
							<Link to="/$locale/reports" params={{ locale }}>
								<ArrowLeft className="mr-2 h-4 w-4" />
								{t("reports.cashier_detail.back")}
							</Link>
						)}
					</Button>
					<div>
						<h1 className="text-2xl font-bold tracking-tight font-heading">
							{data?.username ?? ""}
						</h1>
						<p className="text-sm text-muted-foreground">
							{t("reports.performance.cashier")}
						</p>
					</div>
				</div>
				<div className="flex items-center gap-2">
					<div className="grid gap-1">
						<span className="text-sm font-medium text-muted-foreground">
							{t("reports.date_range")}
						</span>
						<DateRangePicker
							date={{ from: dateRange.start, to: dateRange.end }}
							onDateChange={({ from, to }) =>
								setDateRange({ start: from, end: to })
							}
						/>
					</div>
				</div>
			</div>
			{isError ? (
				<p className="text-center text-muted-foreground">
					{t("reports.cashier_detail.not_found")}
				</p>
			) : (
				<CashierDetailReport
					data={data}
					isLoading={isLoading}
					formatCurrency={formatRupiah}
					formatDate={formatDate}
					t={t}
				/>
			)}
		</div>
	);
}
