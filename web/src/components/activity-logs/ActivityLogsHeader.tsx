import { PageHeader } from "@/components/ui/page-header";

interface ActivityLogsHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function ActivityLogsHeader({ t }: ActivityLogsHeaderProps) {
	return (
		<PageHeader
			title={t("activity_logs.title")}
			subtitle={t("activity_logs.description")}
		/>
	);
}
