import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

interface UsersHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	onCreateClick: () => void;
	canCreate?: boolean;
	actionLabel?: string;
}

export function UsersHeader({
	t,
	onCreateClick,
	canCreate = true,
	actionLabel,
}: UsersHeaderProps) {
	return (
		<PageHeader
			title={t("users.title")}
			subtitle={t("users.description")}
			actions={
				canCreate && (
					<Button onClick={onCreateClick} className="hidden md:inline-flex">
						<Plus className="mr-2 h-4 w-4" />{" "}
						{actionLabel ?? t("users.add_button")}
					</Button>
				)
			}
		/>
	);
}
