import type { ErrorEnvelope } from "@pos-kasir/shared";
import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { unwrap } from "@/lib/api/adapters";
import { axiosInstance, cancellationReasonsApi } from "@/lib/api/client.ts";
import { apiErrorMessage } from "@/lib/api/errors";
import { useRBAC } from "@/lib/auth/rbac";
import i18n from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { HttpError } from "../http";
import type { CancellationReasonResponse } from "../types";

/** Worker row (`cancellation_reasons`): flat camelCase. */
export type CancellationReason = {
	id: number;
	reason: string;
	description: string | null;
	isActive: boolean;
};
export type CancellationReasonInput = {
	reason: string;
	description?: string | null;
	isActive?: boolean;
};

// --- QUERY: List Cancellation Reasons (/api/v1/cancellation-reasons) ---
export const cancellationReasonsListQueryOptions = () =>
	queryOptions<CancellationReasonResponse[], HttpError<ErrorEnvelope>>({
		queryKey: ["cancellation-reasons", "list"],
		queryFn: async () => {
			const res = await cancellationReasonsApi.cancellationReasonsGet();

			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
		},

		staleTime: 1000 * 60 * 30,
	});

// Settings list. `all` (admin only): active and inactive; otherwise active only.
export const cancellationReasonsManageQueryOptions = (all: boolean) =>
	queryOptions<CancellationReason[], HttpError>({
		queryKey: ["cancellation-reasons", all ? "all" : "active"],
		queryFn: async () =>
			unwrap(
				await axiosInstance.get("/cancellation-reasons", {
					params: all ? { all: 1 } : undefined,
				}),
			),
	});

export const useCancellationReasonsListQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/cancellation-reasons");
	const query = useQuery({
		...cancellationReasonsListQueryOptions(),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

type Vars =
	| { kind: "save"; id?: number; body: CancellationReasonInput }
	| { kind: "delete"; id: number };

// One mutation for create / update / delete / toggle: refreshes both lists.
export const useCancellationReasonMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/cancellation-reasons");
	const mutation = useMutation<
		{ mode?: "soft" | "hard" } | null,
		HttpError,
		Vars
	>({
		mutationFn: async (v) =>
			unwrap(
				v.kind === "delete"
					? await axiosInstance.delete(`/cancellation-reasons/${v.id}`)
					: v.id
						? await axiosInstance.put(`/cancellation-reasons/${v.id}`, v.body)
						: await axiosInstance.post("/cancellation-reasons", v.body),
			),
		onSuccess: (data, v) => {
			qc.invalidateQueries({ queryKey: ["cancellation-reasons"] });
			toast.success(
				i18n.t(
					v.kind === "delete"
						? `settings.cancellation.deleted_${data?.mode ?? "hard"}`
						: v.id
							? "settings.cancellation.updated"
							: "settings.cancellation.created",
				),
			);
		},
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("settings.cancellation.save_failed"),
			),
	});
	return { ...mutation, isAllowed };
};
