import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

interface CustomersHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	onCreateClick: () => void;
	canCreate?: boolean;
	actionLabel?: string;
}

export function CustomersHeader({
	t,
	onCreateClick,
	canCreate = true,
	actionLabel,
}: CustomersHeaderProps) {
	return (
		<PageHeader
			title={t("customers.title", "Customers")}
			subtitle={t("customers.description", "Manage your customers directory.")}
			actions={
				canCreate && (
					<Button onClick={onCreateClick} className="hidden md:inline-flex">
						<Plus className="mr-2 h-4 w-4" />{" "}
						{actionLabel ?? t("customers.add_button", "Add Customer")}
					</Button>
				)
			}
		/>
	);
}
