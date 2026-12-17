import { PageHeader } from "@/components/ui/page-header";

interface SettingsHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function SettingsHeader({ t }: SettingsHeaderProps) {
	return (
		<PageHeader
			title={t("settings.title")}
			subtitle={t("settings.description")}
		/>
	);
}
