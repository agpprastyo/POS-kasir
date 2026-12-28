import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { prefetchList } from "@/components/ListArea";
import { RolesTabContent } from "@/components/roles/RolesTabContent";
import { PageHeader } from "@/components/ui/page-header";
import { rolesListQueryOptions } from "@/lib/api/query/roles";
import { guardRoute } from "@/lib/auth/route-guard";

export const Route = createFileRoute("/$locale/_dashboard/roles")({
	beforeLoad: guardRoute("/$locale/roles"),
	loader: ({ context: { queryClient }, cause }) =>
		prefetchList(queryClient.ensureQueryData(rolesListQueryOptions()), cause),
	component: RolesPage,
});

function RolesPage() {
	const { t } = useTranslation();
	return (
		<div className="flex flex-col gap-6">
			<PageHeader title={t("roles.title")} subtitle={t("roles.description")} />
			<RolesTabContent />
		</div>
	);
}
