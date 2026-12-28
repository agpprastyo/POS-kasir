import { createFileRoute, redirect } from "@tanstack/react-router";
import { guardRoute } from "@/lib/auth/route-guard";

const guardRoles = guardRoute("/$locale/roles");

export const Route = createFileRoute("/$locale/_dashboard/roles")({
	beforeLoad: async (args) => {
		await guardRoles(args);
		throw redirect({
			to: "/$locale/users",
			params: { locale: args.params.locale },
			search: {
				page: 1,
				limit: 20,
				search: undefined,
				role: undefined,
				status: undefined,
				tab: "roles",
			},
			replace: true,
		});
	},
});
