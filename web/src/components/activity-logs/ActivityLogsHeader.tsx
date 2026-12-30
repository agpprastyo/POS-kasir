import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

interface ActivityLogsHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	canExport?: boolean;
	isExporting?: boolean;
	onExportClick?: () => void;
}

export function ActivityLogsHeader({
	t,
	canExport = false,
	isExporting = false,
	onExportClick,
}: ActivityLogsHeaderProps) {
	return (
		<PageHeader
			title={t("activity_logs.title")}
			subtitle={t("activity_logs.description")}
			actions={
				canExport &&
				onExportClick && (
					<Button
						variant="outline"
						onClick={onExportClick}
						disabled={isExporting}
					>
						<Download className="mr-2 h-4 w-4" />
						{t("activity_logs.export_csv")}
					</Button>
				)
			}
		/>
	);
}
