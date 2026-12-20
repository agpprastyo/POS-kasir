import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

interface UsersHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	onCreateClick: () => void;
	canCreate?: boolean;
}

export function UsersHeader({
	t,
	onCreateClick,
	canCreate = true,
}: UsersHeaderProps) {
	return (
		<PageHeader
			title={t("users.title")}
			subtitle={t("users.description")}
			actions={
				canCreate && (
					<Button onClick={onCreateClick}>
						<Plus className="mr-2 h-4 w-4" /> {t("users.add_button")}
					</Button>
				)
			}
		/>
	);
}
