import type { OrderCancel, OrderCreate, PayManual } from "@pos-kasir/shared";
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
import { ordersApi, printerApi } from "../../api/client";
import {
	type OrderDetail,
	toOrderDetail,
	toOrderList,
	unwrap,
} from "../adapters";
import type {
	InternalOrdersCancelOrderRequest,
	InternalOrdersMidtransPaymentResponse,
	InternalOrdersOrderDetailResponse,
	InternalOrdersRefundOrderRequest,
	InternalOrdersUpdateOrderItemRequest,
	InternalOrdersUpdateOrderStatusRequest,
	POSKasirInternalCommonErrorResponse,
} from "../generated";

export type OrdersListParams = {
	limit?: number;
	page?: number;
	statuses?: string[];
	userId?: string;
};

export const ordersListQueryOptions = (params?: OrdersListParams) =>
	queryOptions<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>
	>({
		queryKey: ["orders", "list", params],
		queryFn: async () => {
			const res = await ordersApi.ordersGet();
			return toOrderList(unwrap(res), params);
		},
		placeholderData: keepPreviousData,
	});

export const useOrdersListQuery = (params?: OrdersListParams) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/orders");
	const query = useQuery({
		...ordersListQueryOptions(params),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const orderDetailQueryOptions = (id: string) =>
	queryOptions<OrderDetail, AxiosError<POSKasirInternalCommonErrorResponse>>({
		queryKey: ["orders", "detail", id],
		queryFn: async () => {
			const res = await ordersApi.ordersIdGet(id);
			return toOrderDetail(unwrap(res));
		},
		enabled: !!id,
	});

import type { UseQueryOptions } from "@tanstack/react-query";

export const useOrderDetailQuery = (
	id: string,
	options?: Omit<
		UseQueryOptions<
			OrderDetail,
			AxiosError<POSKasirInternalCommonErrorResponse>
		>,
		"queryKey" | "queryFn"
	>,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/orders/{id}");
	const defaultOptions = orderDetailQueryOptions(id);
	const query = useQuery({
		...defaultOptions,
		...options,
		enabled:
			defaultOptions.enabled !== false && (options?.enabled ?? true)
				? isAllowed
				: false,
	});
	return { ...query, isAllowed };
};

export const useCancelOrderMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/orders/{id}/cancel");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string; body: InternalOrdersCancelOrderRequest }
	>({
		mutationKey: ["orders", "cancel"],
		mutationFn: async ({ id, body }) => {
			// Worker reads camelCase `cancellationReasonId` / `cancellationNotes`.
			const cancel: OrderCancel = {
				cancellationReasonId: body.cancellation_reason_id,
				cancellationNotes: body.cancellation_notes,
			};
			const res = await ordersApi.ordersIdCancelPost(id, cancel as never);
			return unwrap(res);
		},
		onSuccess: (_, variables) => {
			qc.invalidateQueries({ queryKey: ["orders", "list"] });
			qc.invalidateQueries({ queryKey: ["orders", "detail", variables.id] });
			toast.success(i18n.t("order.cancel_success"));
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Gagal membatalkan order";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useConfirmManualPaymentMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/orders/{id}/pay-manual");

	const mutation = useMutation<
		OrderDetail,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string; body: PayManual; idempotencyKey?: string }
	>({
		mutationKey: ["orders", "complete-manual-payment"],
		mutationFn: async ({ id, body, idempotencyKey }) => {
			const res = await ordersApi.ordersIdPayManualPost(id, body as never, {
				headers: { "Idempotency-Key": idempotencyKey ?? crypto.randomUUID() },
			});
			return toOrderDetail(unwrap(res));
		},
		onSuccess: (_, variables) => {
			qc.invalidateQueries({ queryKey: ["orders", "list"] });
			qc.invalidateQueries({ queryKey: ["orders", "detail", variables.id] });
			toast.success(i18n.t("order.manual_payment_success"));
		},
		onError: (error) => {
			const msg =
				error.response?.data?.message || "Gagal konfirmasi pembayaran manual";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useInitiateMidtransPaymentMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/orders/{id}/pay-midtrans");

	const mutation = useMutation<
		InternalOrdersMidtransPaymentResponse,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string }
	>({
		mutationKey: ["orders", "process-payment"],
		mutationFn: async ({ id }) => {
			const res = await ordersApi.ordersIdPayMidtransPost(id);
			return unwrap(res);
		},
		onSuccess: (_, variables) => {
			qc.invalidateQueries({ queryKey: ["orders", "list"] });
			qc.invalidateQueries({ queryKey: ["orders", "detail", variables.id] });
			toast.success(i18n.t("order.payment_processed"));
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Gagal memproses pembayaran";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useUpdateOrderStatusMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/orders/{id}/update-status");

	const mutation = useMutation<
		InternalOrdersOrderDetailResponse,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string; body: InternalOrdersUpdateOrderStatusRequest }
	>({
		mutationKey: ["orders", "update-status"],
		mutationFn: async ({ id, body }) => {
			const res = await ordersApi.ordersIdUpdateStatusPost(id, body);
			return unwrap(res);
		},
		onSuccess: (_, variables) => {
			qc.invalidateQueries({ queryKey: ["orders", "list"] });
			qc.invalidateQueries({ queryKey: ["orders", "detail", variables.id] });
			toast.success(i18n.t("order.status_updated"));
		},
		onError: (error) => {
			const msg =
				error.response?.data?.message || "Gagal memperbarui status order";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useCreateOrderMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/orders");

	const mutation = useMutation<
		OrderDetail,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ body: OrderCreate; idempotencyKey: string }
	>({
		mutationKey: ["orders", "create"],
		mutationFn: async ({ body, idempotencyKey }) => {
			const res = await ordersApi.ordersPost(body as never, {
				headers: { "Idempotency-Key": idempotencyKey },
			});
			return toOrderDetail(unwrap(res));
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["orders", "list"] });
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Gagal membuat order";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useUpdateOrderItemsMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/orders/{id}/items");

	const mutation = useMutation<
		InternalOrdersOrderDetailResponse,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string; body: InternalOrdersUpdateOrderItemRequest[] }
	>({
		mutationKey: ["orders", "update-items"],
		mutationFn: async ({ id, body }) => {
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			const res = await ordersApi.ordersIdItemsPatch(id, body as any);
			return unwrap(res);
		},
		onSuccess: (_, variables) => {
			qc.invalidateQueries({ queryKey: ["orders", "list"] });
			qc.invalidateQueries({ queryKey: ["orders", "detail", variables.id] });
			toast.success(i18n.t("order.item_updated"));
		},
		onError: (error) => {
			const msg =
				error.response?.data?.message || "Gagal memperbarui item order";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const usePrintInvoiceMutation = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/orders/{id}/print");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string }
	>({
		mutationKey: ["orders", "print"],
		mutationFn: async ({ id }) => {
			const res = await printerApi.ordersIdPrintPost(id);
			return unwrap(res);
		},
		onSuccess: () => {
			toast.success(i18n.t("order.printing_invoice"));
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Failed to print invoice";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useRefundOrderMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/orders/{id}/refund");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string; body: InternalOrdersRefundOrderRequest }
	>({
		mutationKey: ["orders", "refund"],
		mutationFn: async ({ id, body }) => {
			const res = await ordersApi.ordersIdRefundPost(id, body);
			return unwrap(res);
		},
		onSuccess: (_, variables) => {
			qc.invalidateQueries({ queryKey: ["orders", "list"] });
			qc.invalidateQueries({ queryKey: ["orders", "detail", variables.id] });
			toast.success(
				i18n.t("order.refund_success", "Order refunded successfully"),
			);
		},
		onError: (error) => {
			const msg =
				error.response?.data?.message || "Gagal melakukan refund order";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};
