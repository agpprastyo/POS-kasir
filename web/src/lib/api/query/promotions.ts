import type {
	Promotion,
	PromotionCreate,
	PromotionUpdate,
} from "@pos-kasir/shared";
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
import { axiosInstance, ordersApi } from "../../api/client";
import {
	asArray,
	type OrderDetail,
	type Pagination,
	paginate,
	toOrderDetail,
	unwrap,
} from "../adapters";
import type { POSKasirInternalCommonErrorResponse } from "../generated";

export type { Promotion, PromotionCreate, PromotionUpdate };

export interface PagedPromotionResponse {
	promotions: Promotion[];
	pagination: Pagination;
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
			const res = await axiosInstance.get("/promotions");
			const { items, pagination } = paginate(
				asArray(unwrap(res)) as Promotion[],
				params,
			);
			return { promotions: items, pagination };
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
		PromotionCreate
	>({
		mutationKey: ["promotions", "create"],
		mutationFn: async (body) => {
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
		{ id: string; body: PromotionUpdate }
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
			const res = await axiosInstance.delete(
				`/promotions/${encodeURIComponent(id)}`,
			);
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
