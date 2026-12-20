import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

interface CustomersHeaderProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	onCreateClick: () => void;
	canCreate?: boolean;
}

export function CustomersHeader({
	t,
	onCreateClick,
	canCreate = true,
}: CustomersHeaderProps) {
	return (
		<PageHeader
			title={t("customers.title", "Customers")}
			subtitle={t("customers.description", "Manage your customers directory.")}
			actions={
				canCreate && (
					<Button onClick={onCreateClick}>
						<Plus className="mr-2 h-4 w-4" />{" "}
						{t("customers.add_button", "Add Customer")}
					</Button>
				)
			}
		/>
	);
}
