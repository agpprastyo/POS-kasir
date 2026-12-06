import { QueryCache } from "@tanstack/query-core";
import { MutationCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isForbiddenError } from "@/lib/api/errors";
import i18n from "@/lib/i18n";

export const makeQueryClient = () => {
	return new QueryClient({
		queryCache: new QueryCache({
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			onError: (error: any) => {
				if (typeof window === "undefined") return;
				if (error.response?.status === 401) return;
				if (isForbiddenError(error)) {
					toast.error(i18n.t("common.forbidden.toast"));
					return;
				}
				toast.error(
					i18n.t("common.error.load_failed", { message: error.message }),
				);
			},
		}),
		mutationCache: new MutationCache({
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			onError: (error: any, _variables, _context, mutation) => {
				if (typeof window === "undefined") return;
				if (mutation.options.onError) return;
				const msg = isForbiddenError(error)
					? i18n.t("common.forbidden.toast")
					: error.response?.data?.message ||
						i18n.t("common.error.default_message");
				toast.error(msg);
			},
		}),
		defaultOptions: {
			queries: {
				staleTime: 1000 * 60,
				refetchOnWindowFocus: false,
				retry: false,
				// On the server we might want to prevent throwing to error boundaries or suspending indefinitely for failed API requests
				throwOnError: typeof window === "undefined" ? false : undefined,
			},
		},
	});
};
