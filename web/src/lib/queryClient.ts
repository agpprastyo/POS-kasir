import { QueryCache } from "@tanstack/query-core";
import { MutationCache, QueryClient } from "@tanstack/react-query";
import { isForbiddenError, isNetworkError } from "@/lib/api/errors";
import i18n from "@/lib/i18n";
import { toast } from "@/lib/toast";

// Fixed id so concurrent 403s collapse into one toast.
export const FORBIDDEN_TOAST_ID = "forbidden";

let current: QueryClient | undefined;
/** The browser's query client, for code outside React (the offline 401 hook). */
export const getQueryClient = () => current;

const build = () => {
	return new QueryClient({
		queryCache: new QueryCache({
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			onError: (error: any) => {
				if (typeof window === "undefined") return;
				if (error.response?.status === 401) return;
				if (isForbiddenError(error)) {
					toast.error(i18n.t("common.forbidden.toast"), {
						id: FORBIDDEN_TOAST_ID,
					});
					return;
				}
				if (isNetworkError(error)) {
					toast.error(i18n.t("offline.desc"), { id: "offline" });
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
				if (isForbiddenError(error)) {
					toast.error(i18n.t("common.forbidden.toast"), {
						id: FORBIDDEN_TOAST_ID,
					});
					return;
				}
				toast.error(
					error.response?.data?.message ||
						i18n.t("common.error.default_message"),
				);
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

export const makeQueryClient = () => {
	const qc = build();
	current = qc;
	return qc;
};
