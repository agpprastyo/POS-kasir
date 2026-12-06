import { createFileRoute } from "@tanstack/react-router";
import { ForbiddenPage } from "@/components/ForbiddenPage";

export const Route = createFileRoute("/$locale/_dashboard/forbidden")({
	component: () => <ForbiddenPage />,
});
