import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

interface PromotionsHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	onCreateClick: () => void;
	canCreate: boolean;
}

export function PromotionsHeader({
	t,
	onCreateClick,
	canCreate,
}: PromotionsHeaderProps) {
	return (
		<PageHeader
			title={t("promotions.title")}
			subtitle={t("promotions.description")}
			actions={
				canCreate && (
					<Button onClick={onCreateClick}>
						<Plus className="mr-2 h-4 w-4" /> {t("promotions.add_button")}
					</Button>
				)
			}
		/>
	);
}
