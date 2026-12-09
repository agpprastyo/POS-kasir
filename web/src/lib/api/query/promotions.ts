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
import { axiosInstance, ordersApi, promotionsApi } from "../../api/client";
import {
	type OrderDetail,
	type PromotionPayload,
	type PromotionUpdatePayload,
	toOrderDetail,
	toPromotionList,
	unwrap,
} from "../adapters";
import type {
	POSKasirInternalCommonErrorResponse,
	POSKasirInternalPromotionsRepositoryDiscountType,
} from "../generated";

export interface Promotion {
	id: string;
	name: string;
	description?: string;
	discount_type: POSKasirInternalPromotionsRepositoryDiscountType;
	discount_value: number;
	max_discount_amount?: number;
	min_order_amount: number;
	is_active: boolean;
	created_at: string;
	updated_at: string;
	deleted_at?: string;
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

// The Worker has no GET by id and no restore: edit goes through `PUT /promotions/:id`.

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
			// the generated client types the Go snake_case body, not the Worker `promoSchema`
			const res = await axiosInstance.post("/promotions", body);
			return res.data?.data;
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["promotions", "list"] });
			toast.success(i18n.t("promotions.messages.create_success"));
		},
		onError: (error) => {
			toast.error(
				error.response?.data?.message ||
					i18n.t("promotions.messages.create_error"),
			);
		},
	});

	return { ...mutation, isAllowed };
};

/** `PUT /promotions/:id`, partial body. onError toasts the API message once. */
export const useUpdatePromotionMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/promotions/{id}");

	const mutation = useMutation<
		Promotion,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string; body: PromotionUpdatePayload }
	>({
		mutationKey: ["promotions", "update"],
		mutationFn: async ({ id, body }) => {
			const res = await axiosInstance.put(
				`/promotions/${encodeURIComponent(id)}`,
				body,
			);
			return res.data?.data;
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["promotions", "list"] });
			toast.success(i18n.t("promotions.messages.update_success"));
		},
		onError: (error) => {
			toast.error(
				error.response?.data?.message ||
					i18n.t("promotions.messages.update_error"),
			);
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
			const msg =
				error.response?.data?.message ||
				i18n.t("promotions.messages.delete_error");
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};
