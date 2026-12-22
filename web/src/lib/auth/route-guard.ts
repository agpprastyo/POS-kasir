import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { meQueryOptions } from "@/lib/api/query/auth";
import { canAccessRoute } from "./permissions";

/** `beforeLoad` factory: user without the route permission goes to the in-layout 403 page (session and locale kept). */
export const guardRoute =
	(route: string) =>
	async ({
		context,
		params,
	}: {
		context: { queryClient: QueryClient };
		params: { locale: string };
	}) => {
		const user = await context.queryClient.ensureQueryData(meQueryOptions());
		if (!canAccessRoute(user, route)) {
			throw redirect({
				to: "/$locale/forbidden",
				params: { locale: params.locale },
				replace: true,
			});
		}
	};
