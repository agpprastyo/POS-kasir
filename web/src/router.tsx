import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { ErrorPage } from "@/components/ErrorPage";
import { ForbiddenPage } from "@/components/ForbiddenPage";
import { NotFoundPage } from "@/components/NotFoundPage";

import { isForbiddenError } from "./lib/api/errors";
import { makeQueryClient } from "./lib/queryClient";
import { routeTree } from "./routeTree.gen";

export function createRouter() {
	const queryClient = makeQueryClient();

	const router = createTanStackRouter({
		routeTree,
		context: {
			queryClient,
		},
		defaultNotFoundComponent: NotFoundPage,
		defaultErrorComponent: ({ error, reset }) =>
			isForbiddenError(error) ? (
				<ForbiddenPage />
			) : (
				<ErrorPage error={error} reset={reset} />
			),
		scrollRestoration: true,
		defaultPreloadStaleTime: 0,
		Wrap: ({ children }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
	});

	return router;
}

export const getRouter = createRouter;

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof createRouter>;
	}
}
