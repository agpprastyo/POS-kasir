import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/$locale/_dashboard/roles")({
	beforeLoad: ({ params }) => {
		throw redirect({
			to: "/$locale/users",
			params: { locale: params.locale },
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
