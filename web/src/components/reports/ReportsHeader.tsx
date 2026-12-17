import { DateRangePicker } from "@/components/ui/date-range-picker";
import { PageHeader } from "@/components/ui/page-header";

interface ReportsHeaderProps {
	dateRange: { start: string; end: string };
	onDateChange: (type: "start" | "end", value: string) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function ReportsHeader({
	dateRange,
	onDateChange,
	t,
}: ReportsHeaderProps) {
	return (
		<PageHeader
			title={t("reports.title")}
			subtitle={t("reports.subtitle")}
			actions={
				<div className="grid gap-1">
					<label className="text-sm font-medium text-muted-foreground">
						{t("reports.date_range")}
					</label>
					<DateRangePicker
						date={{ from: dateRange.start, to: dateRange.end }}
						onDateChange={({ from, to }) => {
							onDateChange("start", from);
							onDateChange("end", to);
						}}
					/>
				</div>
			}
		/>
	);
}
