import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

interface ProductHeaderProps {
	canCreate: boolean;
	openCreateModal: () => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function ProductHeader({
	canCreate,
	openCreateModal,
	t,
}: ProductHeaderProps) {
	return (
		<PageHeader
			title={t("products.title")}
			subtitle={t("products.description")}
			actions={
				canCreate && (
					<Button onClick={openCreateModal} className="rounded-sharp">
						<Plus className="mr-2 h-4 w-4" /> {t("products.add_button")}
					</Button>
				)
			}
		/>
	);
}
