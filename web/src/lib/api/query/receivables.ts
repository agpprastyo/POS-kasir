import type { ErrorEnvelope } from "@lokakas/shared";
import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { unwrap } from "@/lib/api/adapters";
import { http } from "@/lib/api/client.ts";
import { apiErrorMessage } from "@/lib/api/errors";
import { useRBAC } from "@/lib/auth/rbac";
import i18n from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { HttpError } from "../http";

export interface ReceivableRow {
	id: string;
	customerId: string;
	customerName: string;
	orderId: string | null;
	totalAmount: number;
	paidAmount: number;
	remainingAmount: number;
	status: "unpaid" | "partial" | "paid";
	dueDate: string | null;
	note: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface ReceivableAgingSummary {
	current: number;
	days_1_30: number;
	days_31_60: number;
	days_61_90: number;
	days_over_90: number;
	totalRemaining: number;
}

export interface CreateReceivableInput {
	customerId: string;
	orderId?: string;
	totalAmount: number;
	dueDate?: string;
	note?: string;
}

export interface PayReceivableInput {
	receivableId: string;
	amount: number;
	paymentMethod?: string;
	shiftId?: string;
	note?: string;
}

export const receivablesListQueryOptions = (params?: {
	status?: "unpaid" | "partial" | "paid";
	customerId?: string;
}) =>
	queryOptions<ReceivableRow[], HttpError<ErrorEnvelope>>({
		queryKey: ["receivables", "list", params ?? {}],
		queryFn: async () => {
			const search = new URLSearchParams();
			if (params?.status) search.set("status", params.status);
			if (params?.customerId) search.set("customerId", params.customerId);
			const qs = search.toString();
			return unwrap(await http.get(`/receivables${qs ? `?${qs}` : ""}`));
		},
	});

export const useReceivablesQuery = (params?: {
	status?: "unpaid" | "partial" | "paid";
	customerId?: string;
}) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/receivables");
	const query = useQuery({
		...receivablesListQueryOptions(params),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const receivablesAgingQueryOptions = () =>
	queryOptions<ReceivableAgingSummary, HttpError<ErrorEnvelope>>({
		queryKey: ["receivables", "aging"],
		queryFn: async () => unwrap(await http.get("/receivables/aging")),
	});

export const useReceivablesAgingQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/receivables/aging");
	const query = useQuery({
		...receivablesAgingQueryOptions(),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const useCreateReceivableMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/receivables");
	const mutation = useMutation<unknown, HttpError, CreateReceivableInput>({
		mutationKey: ["receivables", "create"],
		mutationFn: async (body) => unwrap(await http.post("/receivables", body)),
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["receivables"] });
			toast.success(i18n.t("receivables.messages.create_success"));
		},
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("receivables.messages.failed"),
			),
	});
	return { ...mutation, isAllowed };
};

export const usePayReceivableMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/receivables/{id}/payments");
	const mutation = useMutation<unknown, HttpError, PayReceivableInput>({
		mutationKey: ["receivables", "pay"],
		mutationFn: async ({ receivableId, ...body }) =>
			unwrap(
				await http.post(
					`/receivables/${encodeURIComponent(receivableId)}/payments`,
					body,
				),
			),
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["receivables"] });
			toast.success(i18n.t("receivables.messages.pay_success"));
		},
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("receivables.messages.failed"),
			),
	});
	return { ...mutation, isAllowed };
};
