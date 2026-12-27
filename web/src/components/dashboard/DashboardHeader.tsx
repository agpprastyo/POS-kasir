import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";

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
			<PageHeader
				className="min-w-0"
				titleClassName="text-xl sm:text-2xl md:text-3xl truncate"
				title={
					<>
						{t("auth.welcome_back", "Welcome back")}, {username}!
					</>
				}
				subtitle={t(
					"dashboard.welcome_subtitle",
					"Here is what is happening with your store today.",
				)}
			/>

			<div className="grid w-full gap-1 md:w-[260px]">
				<Label
					htmlFor="dashboard-date-range"
					className="text-sm font-medium text-foreground"
				>
					{t("reports.date_range")}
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
