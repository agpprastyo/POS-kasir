import { Calendar as CalendarIcon, Check } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { cn, formatDate } from "@/lib/utils";

interface DateRangePickerProps extends React.HTMLAttributes<HTMLDivElement> {
	date: { from: string; to: string };
	onDateChange: (date: { from: string; to: string }) => void;
}

// Local YYYY-MM-DD, `daysAgo` days before today.
const ymd = (daysAgo = 0) => {
	const d = new Date();
	d.setDate(d.getDate() - daysAgo);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function DateRangePicker({
	className,
	id = "date",
	date,
	onDateChange,
}: DateRangePickerProps) {
	const { t } = useTranslation();
	const [isOpen, setIsOpen] = React.useState(false);
	const [draft, setDraft] = React.useState(date);

	React.useEffect(() => {
		if (!isOpen) setDraft(date);
	}, [date, isOpen]);

	const handleApply = (range: { from: string; to: string }) => {
		if (range.from && range.to) {
			onDateChange(range);
			setIsOpen(false);
		}
	};

	const presets = [
		{
			label: t("reports.date_ranges.today", "Today"),
			value: { from: ymd(), to: ymd() },
		},
		{
			label: t("reports.date_ranges.yesterday", "Yesterday"),
			value: { from: ymd(1), to: ymd(1) },
		},
		{
			label: t("reports.date_ranges.last_7_days", "Last 7 Days"),
			value: { from: ymd(6), to: ymd() },
		},
		{
			label: t("reports.date_ranges.last_30_days", "Last 30 Days"),
			value: { from: ymd(29), to: ymd() },
		},
	];

	return (
		<div className={cn("grid gap-2", className)}>
			<Popover open={isOpen} onOpenChange={setIsOpen}>
				<PopoverTrigger asChild>
					<Button
						id={id}
						variant={"outline"}
						className={cn(
							"w-[260px] justify-start text-left font-normal",
							!date && "text-muted-foreground",
						)}
					>
						<CalendarIcon className="mr-2 h-4 w-4" />
						{date?.from ? (
							date.to ? (
								<>
									{formatDate(date.from)} - {formatDate(date.to)}
								</>
							) : (
								formatDate(date.from)
							)
						) : (
							<span>{t("common.pick_date_range", "Pick a date range")}</span>
						)}
					</Button>
				</PopoverTrigger>
				<PopoverContent className="w-auto p-0" align="end">
					<div className="flex flex-col md:flex-row">
						<div className="flex flex-col gap-1 border-r p-3 pr-4">
							<span className="mb-2 text-sm font-medium text-muted-foreground uppercase px-2">
								{t("reports.date_ranges.quick_select", "Quick Select")}
							</span>
							{presets.map((preset) => (
								<Button
									key={preset.label}
									variant="ghost"
									size="sm"
									className="justify-start text-sm font-normal"
									onClick={() => {
										setDraft(preset.value);
										handleApply(preset.value);
									}}
								>
									{preset.label}
								</Button>
							))}
						</div>
						<div className="flex flex-col gap-3 p-3">
							<label className="grid gap-1 text-sm">
								{t("common.date_from", "From")}
								<Input
									type="date"
									value={draft.from}
									max={draft.to || undefined}
									onChange={(e) => setDraft({ ...draft, from: e.target.value })}
								/>
							</label>
							<label className="grid gap-1 text-sm">
								{t("common.date_to", "To")}
								<Input
									type="date"
									value={draft.to}
									min={draft.from || undefined}
									onChange={(e) => setDraft({ ...draft, to: e.target.value })}
								/>
							</label>
							<div className="mt-1 flex justify-end gap-2 border-t pt-4">
								<Button
									variant="outline"
									size="sm"
									onClick={() => setIsOpen(false)}
								>
									{t("common.cancel", "Cancel")}
								</Button>
								<Button
									size="sm"
									onClick={() => handleApply(draft)}
									disabled={!draft.from || !draft.to || draft.from > draft.to}
								>
									<Check className="mr-2 h-4 w-4" />
									{t("common.apply", "Apply")}
								</Button>
							</div>
						</div>
					</div>
				</PopoverContent>
			</Popover>
		</div>
	);
}
