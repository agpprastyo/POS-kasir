import { queryOptions, useQuery } from "@tanstack/react-query";
import type { AxiosError } from "axios";
import { useRBAC } from "@/lib/auth/rbac";
import { paymentMethodsApi } from "../client";
import type {
	InternalPaymentMethodsPaymentMethodResponse,
	POSKasirInternalCommonErrorResponse,
} from "../generated";

export const paymentMethodsListQueryOptions = () =>
	queryOptions<
		InternalPaymentMethodsPaymentMethodResponse[],
		AxiosError<POSKasirInternalCommonErrorResponse>
	>({
		queryKey: ["payment-methods", "list"],
		queryFn: async () => {
			const res = await paymentMethodsApi.paymentMethodsGet();
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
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
