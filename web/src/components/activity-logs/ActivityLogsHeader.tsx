import { ActivitySquare, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ActivityLogsHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	onClearFilters: () => void;
}

export function ActivityLogsHeader({
	t,
	onClearFilters,
}: ActivityLogsHeaderProps) {
	return (
		<div className="flex items-center justify-between">
			<div className="flex items-center gap-3">
				<div className="h-10 w-10 rounded-sharp bg-primary/10 flex items-center justify-center">
					<ActivitySquare className="h-5 w-5 text-primary" />
				</div>
				<div>
					<h2 className="text-2xl font-bold tracking-tight font-heading">
						{t("activity_logs.title")}
					</h2>
					<p className="text-sm text-muted-foreground">
						{t("activity_logs.description")}
					</p>
				</div>
			</div>
			<Button
				variant="outline"
				onClick={onClearFilters}
				className="rounded-sharp"
			>
				<X className="mr-2 h-4 w-4" />
				{t("common.clear_filters")}
			</Button>
		</div>
	);
}
