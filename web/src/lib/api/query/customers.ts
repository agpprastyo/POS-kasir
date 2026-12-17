import type {
	CustomerCreate,
	CustomerUpdate,
	ErrorEnvelope,
} from "@pos-kasir/shared";
import {
	keepPreviousData,
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRBAC } from "@/lib/auth/rbac";
import { toast } from "@/lib/toast";
import { axiosInstance, customersApi } from "../../api/client.ts";
import {
	type CustomerView,
	toCustomer,
	toCustomerList,
	unwrap,
} from "../adapters";
import type { HttpError } from "../http";

/** Pelanggan seperti yang dibaca komponen (hasil `toCustomer` dari baris `Customer` shared). */
export type Customer = CustomerView;
export type CustomerListResponse = ReturnType<typeof toCustomerList>;

export type CustomersListParams = {
	page?: number;
	limit?: number;
	search?: string;
};

// --- QUERY: Get All Customers (/api/v1/customers) ---
export const customersListQueryOptions = (params?: CustomersListParams) =>
	queryOptions<CustomerListResponse, HttpError<ErrorEnvelope>>({
		queryKey: ["customers", "list", params],
		retryOnMount: false,
		queryFn: async () => {
			const { withCatalogCache } = await import("@/offline/catalog-cache");
			const raw = await withCatalogCache("customers", async () => {
				const res = await customersApi.customersGet();
				return unwrap(res);
			});
			return toCustomerList(raw, params);
		},
		placeholderData: keepPreviousData,
	});

export const useCustomersListQuery = (params?: CustomersListParams) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/customers");
	const query = useQuery({
		...customersListQueryOptions(params),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

// --- QUERY: Get Customer By ID (/api/v1/customers/{id}) ---
export const customerDetailQueryOptions = (id: string) =>
	queryOptions<Customer, HttpError<ErrorEnvelope>>({
		queryKey: ["customers", "detail", id],
		queryFn: async () => {
			const res = await customersApi.customersIdGet(id);
			return toCustomer(unwrap(res));
		},
		enabled: !!id,
	});

export const useCustomerDetailQuery = (id: string) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/customers/{id}");
	const options = customerDetailQueryOptions(id);
	const query = useQuery({
		...options,
		enabled: options.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const useCreateCustomerMutation = () => {
	const { t } = useTranslation();
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/customers");

	return {
		...useMutation({
			mutationKey: ["customers", "create"],
			mutationFn: async (body: CustomerCreate) => {
				const res = await axiosInstance.post("/customers", body);
				return toCustomer(unwrap(res));
			},
			onSuccess: async () => {
				await qc.invalidateQueries({ queryKey: ["customers", "list"] });
				toast.success(t("customers.messages.create_success"));
			},
			onError: (error: HttpError<ErrorEnvelope>) => {
				const msg = error.response?.data?.message || "Unknown error";
				toast.error(t("customers.messages.create_failed", { message: msg }));
			},
		}),
		isAllowed,
	};
};

export const useUpdateCustomerMutation = () => {
	const { t } = useTranslation();
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/customers/{id}");

	return {
		...useMutation({
			mutationKey: ["customers", "update"],
			mutationFn: async ({
				id,
				body,
			}: {
				id: string;
				body: CustomerUpdate;
			}) => {
				const res = await axiosInstance.put(
					`/customers/${encodeURIComponent(id)}`,
					body,
				);
				return toCustomer(unwrap(res));
			},
			onSuccess: async (variables) => {
				await qc.invalidateQueries({ queryKey: ["customers", "list"] });
				await qc.invalidateQueries({
					queryKey: ["customers", "detail", variables.id],
				});
				toast.success(t("customers.messages.update_success"));
			},
			onError: (error: HttpError<ErrorEnvelope>) => {
				const msg = error.response?.data?.message || "Unknown error";
				toast.error(t("customers.messages.update_failed", { message: msg }));
			},
		}),
		isAllowed,
	};
};

export const useDeleteCustomerMutation = () => {
	const { t } = useTranslation();
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("DELETE", "/customers/{id}");

	return {
		...useMutation({
			mutationKey: ["customers", "delete"],
			mutationFn: async (id: string) => {
				const res = await customersApi.customersIdDelete(id);
				return unwrap(res);
			},
			onSuccess: async () => {
				await qc.invalidateQueries({ queryKey: ["customers", "list"] });
				toast.success(t("customers.messages.delete_success"));
			},
			onError: (error: HttpError<ErrorEnvelope>) => {
				const msg = error.response?.data?.message || "Unknown error";
				toast.error(t("customers.messages.delete_failed", { message: msg }));
			},
		}),
		isAllowed,
	};
};
