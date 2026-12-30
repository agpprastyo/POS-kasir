import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

interface PromotionsHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	onCreateClick: () => void;
	canCreate: boolean;
	actionLabel?: string;
}

export function PromotionsHeader({
	t,
	onCreateClick,
	canCreate,
	actionLabel,
}: PromotionsHeaderProps) {
	return (
		<PageHeader
			title={t("promotions.title")}
			subtitle={t("promotions.description")}
			actions={
				canCreate && (
					<Button onClick={onCreateClick} className="hidden md:inline-flex">
						<Plus className="mr-2 h-4 w-4" />{" "}
						{actionLabel ?? t("promotions.add_button")}
					</Button>
				)
			}
		/>
	);
}
