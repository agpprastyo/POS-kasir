import type {
	ErrorEnvelope,
	PaymentMethodCreate,
	PaymentMethodUpdate,
} from "@lokakas/shared";
import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useRBAC } from "@/lib/auth/rbac";
import { paymentMethodsApi } from "../client";
import type { HttpError } from "../http";
import type { PaymentMethodResponse, PaymentMethodType } from "../types";

export const paymentMethodsListQueryOptions = () =>
	queryOptions<PaymentMethodResponse[], HttpError<ErrorEnvelope>>({
		queryKey: ["payment-methods", "list"],
		queryFn: async () => {
			const { withCatalogCache } = await import("@/offline/catalog-cache");
			return withCatalogCache("payment-methods", async () => {
				const res = await paymentMethodsApi.paymentMethodsGet();
				// biome-ignore lint/suspicious/noExplicitAny: legacy any
				return (res.data as any).data;
			});
		},
	});

export const usePaymentMethodsListQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/payment-methods");
	const query = useQuery({
		...paymentMethodsListQueryOptions(),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const usePaymentMethodsAdminQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/payment-methods");
	const query = useQuery<PaymentMethodResponse[], HttpError<ErrorEnvelope>>({
		queryKey: ["payment-methods", "admin"],
		queryFn: async () => {
			const res = await paymentMethodsApi.paymentMethodsGet(true);
			return (res.data as { data: PaymentMethodResponse[] }).data;
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const useCreatePaymentMethodMutation = () => {
	const qc = useQueryClient();
	return useMutation<
		PaymentMethodResponse,
		HttpError<ErrorEnvelope>,
		PaymentMethodCreate
	>({
		mutationFn: async (body) => {
			const res = await paymentMethodsApi.paymentMethodsCreate(body);
			return (res.data as { data: PaymentMethodResponse }).data;
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["payment-methods"] });
		},
	});
};

export const useUpdatePaymentMethodMutation = () => {
	const qc = useQueryClient();
	return useMutation<
		PaymentMethodResponse,
		HttpError<ErrorEnvelope>,
		{ id: number; data: PaymentMethodUpdate }
	>({
		mutationFn: async ({ id, data }) => {
			const res = await paymentMethodsApi.paymentMethodsUpdate(id, data);
			return (res.data as { data: PaymentMethodResponse }).data;
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["payment-methods"] });
		},
	});
};

export type PaymentKind = PaymentMethodType;

export const paymentKind = (
	method?: Pick<PaymentMethodResponse, "type"> | null,
): PaymentKind => {
	if (
		method?.type === "cash" ||
		method?.type === "qris" ||
		method?.type === "manual"
	) {
		return method.type;
	}
	return "manual";
};

export type ParsedPaymentMethodConfig = {
	qrisImageUrl?: string;
	instructions?: string;
};

export const parsePaymentMethodConfig = (
	raw?: string | null,
): ParsedPaymentMethodConfig => {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (!parsed || typeof parsed !== "object") return {};
		const obj = parsed as Record<string, unknown>;
		return {
			qrisImageUrl:
				typeof obj.qrisImageUrl === "string" && obj.qrisImageUrl.trim()
					? obj.qrisImageUrl.trim()
					: undefined,
			instructions:
				typeof obj.instructions === "string" && obj.instructions.trim()
					? obj.instructions.trim()
					: undefined,
		};
	} catch {
		return {};
	}
};
