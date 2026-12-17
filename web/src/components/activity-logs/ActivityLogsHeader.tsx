import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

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
		<PageHeader
			title={t("activity_logs.title")}
			subtitle={t("activity_logs.description")}
			actions={
				<Button
					variant="outline"
					onClick={onClearFilters}
					className="rounded-sharp"
				>
					<X className="mr-2 h-4 w-4" />
					{t("common.clear_filters")}
				</Button>
			}
		/>
	);
}
