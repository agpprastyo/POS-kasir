import {
	keepPreviousData,
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type { AxiosError } from "axios";
import { toast } from "sonner";
import { useRBAC } from "@/lib/auth/rbac";
import i18n from "@/lib/i18n";
import { ordersApi, promotionsApi } from "../../api/client";
import {
	type OrderDetail,
	type PromotionPayload,
	toOrderDetail,
	toPromotionList,
	unwrap,
} from "../adapters";
import type {
	POSKasirInternalCommonErrorResponse,
	POSKasirInternalPromotionsRepositoryDiscountType,
	POSKasirInternalPromotionsRepositoryPromotionRuleType,
	POSKasirInternalPromotionsRepositoryPromotionScope,
	POSKasirInternalPromotionsRepositoryPromotionTargetType,
} from "../generated";

export interface PromotionRuleResponse {
	id: string;
	rule_type: POSKasirInternalPromotionsRepositoryPromotionRuleType;
	rule_value: string;
	description?: string;
}

export interface PromotionTargetResponse {
	id: string;
	target_type: POSKasirInternalPromotionsRepositoryPromotionTargetType;
	target_id: string;
}

export interface Promotion {
	id: string;
	name: string;
	description?: string;
	scope: POSKasirInternalPromotionsRepositoryPromotionScope;
	discount_type: POSKasirInternalPromotionsRepositoryDiscountType;
	discount_value: number;
	max_discount_amount?: number;
	min_order_amount: number;
	start_date?: string;
	end_date?: string;
	is_active: boolean;
	created_at: string;
	updated_at: string;
	deleted_at?: string;
	rules: PromotionRuleResponse[];
	targets: PromotionTargetResponse[];
}

export interface PagedPromotionResponse {
	promotions: Promotion[];
	pagination: {
		current_page: number;
		total_page: number;
		total_data: number;
		per_page: number;
	};
}

export type PromotionsListParams = {
	limit?: number;
	page?: number;
	trash?: boolean;
};

export const promotionsListQueryOptions = (params?: PromotionsListParams) =>
	queryOptions<
		PagedPromotionResponse,
		AxiosError<POSKasirInternalCommonErrorResponse>
	>({
		queryKey: ["promotions", "list", params],
		queryFn: async () => {
			const res = await promotionsApi.promotionsGet();
			return toPromotionList(unwrap(res), params);
		},
		placeholderData: keepPreviousData,
	});

export const usePromotionsListQuery = (params?: PromotionsListParams) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/promotions");
	const query = useQuery({
		...promotionsListQueryOptions(params),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

// The Worker has list, create and delete only: no detail or update hooks.

/** `POST /orders/:id/apply-promotion`; `null` removes the promotion. onError toasts the API message once. */
export const useApplyPromotionMutation = () => {
	const qc = useQueryClient();
	return useMutation<
		OrderDetail,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string; promotionId: string | null }
	>({
		mutationKey: ["orders", "apply-promotion"],
		mutationFn: async ({ id, promotionId }) => {
			const res = await ordersApi.ordersIdApplyPromotionPost(id, {
				promotionId,
			} as never);
			return toOrderDetail(unwrap(res));
		},
		onSuccess: (order, { id }) => {
			qc.setQueryData(["orders", "detail", id], order);
			qc.invalidateQueries({ queryKey: ["orders", "list"] });
		},
		onError: (error) => {
			toast.error(
				error.response?.data?.message || i18n.t("order.errors.apply_promotion"),
			);
		},
	});
};

export const useRestorePromotionMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/promotions/{id}/restore");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		string
	>({
		mutationKey: ["promotions", "restore"],
		mutationFn: async (id) => {
			const res = await promotionsApi.promotionsIdRestorePost(id);
			return unwrap(res);
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["promotions", "list"] });
			toast.success(i18n.t("promotions.messages.restore_success"));
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Gagal memulihkan promosi";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useCreatePromotionMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/promotions");

	const mutation = useMutation<
		Promotion,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		PromotionPayload
	>({
		mutationKey: ["promotions", "create"],
		mutationFn: async (body) => {
			const res = await promotionsApi.promotionsPost(body as never);
			return unwrap(res);
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["promotions", "list"] });
			toast.success(i18n.t("promotions.messages.create_success"));
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Gagal membuat promosi";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useDeletePromotionMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("DELETE", "/promotions/{id}");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		string
	>({
		mutationKey: ["promotions", "delete"],
		mutationFn: async (id) => {
			const res = await promotionsApi.promotionsIdDelete(id);
			return unwrap(res);
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["promotions", "list"] });
			toast.success(i18n.t("promotions.messages.delete_success"));
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Gagal menghapus promosi";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};
