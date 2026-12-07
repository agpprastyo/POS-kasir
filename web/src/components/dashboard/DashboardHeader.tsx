import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Label } from "@/components/ui/label";

interface DashboardHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	username: string;
	startDate: string;
	endDate: string;
	onDateChange: (range: { from: string; to: string }) => void;
}

export function DashboardHeader({
	t,
	username,
	startDate,
	endDate,
	onDateChange,
}: DashboardHeaderProps) {
	return (
		<div className="flex flex-col justify-between gap-4 border border-hairline bg-panel p-4 sm:p-6 md:flex-row md:items-end md:p-8">
			<div className="min-w-0">
				<h1 className="break-words font-heading text-2xl font-bold tracking-tight md:text-3xl">
					{t("auth.welcome_back", "Welcome back")}, {username}!
				</h1>
				<p className="mt-1 text-muted-foreground">
					{t(
						"dashboard.welcome_subtitle",
						"Here is what is happening with your store today.",
					)}
				</p>
			</div>

			<div className="grid w-full gap-1 md:w-[260px]">
				<Label
					htmlFor="dashboard-date-range"
					className="text-sm font-medium text-foreground"
				>
					{t("reports.date_range", "Date Range")}
				</Label>
				<div className="[&_button]:h-11 [&_button]:w-full [&_button]:font-mono">
					<DateRangePicker
						id="dashboard-date-range"
						date={{ from: startDate, to: endDate }}
						onDateChange={onDateChange}
					/>
				</div>
			</div>
		</div>
	);
}
