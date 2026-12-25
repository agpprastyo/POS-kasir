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
import { customersApi, http } from "../../api/client.ts";
import { FORBIDDEN_TOAST_ID } from "../../queryClient";
import {
	asArray,
	type CustomerView,
	matches,
	toCustomer,
	toCustomerList,
	unwrap,
} from "../adapters";
import { isForbiddenError } from "../errors";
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

/** Device-cache key of the picker's recent rows (`Customer` views); the management page owns `customers` (raw full list). */
const RECENT_KEY = "customers-recent";

/** Rows the order-page picker asks for (API default 50, max 100); also the offline cache size. */
export const CUSTOMER_PICKER_LIMIT = 20;

// --- QUERY: picker search (/api/v1/customers?q=&limit=) ---
// Under ["customers","list"] so a create/update/delete refreshes it. `q` < 2 chars = recent list.
export const customerSearchQueryOptions = (term: string) => {
	const q = term.trim().length >= 2 ? term.trim() : "";
	return queryOptions<Customer[], HttpError<ErrorEnvelope>>({
		queryKey: ["customers", "list", "picker", q],
		// Offline the default networkMode pauses the fetch, so the cache fallback would never run.
		networkMode: "always",
		placeholderData: keepPreviousData,
		queryFn: async () => {
			const cache = await import("@/offline/catalog-cache");
			const fetchRows = async () =>
				(
					asArray(
						unwrap(
							await customersApi.customersGet({
								q: q || undefined,
								limit: CUSTOMER_PICKER_LIMIT,
							}),
						),
					) as Parameters<typeof toCustomer>[0][]
				).map(toCustomer);
			// Only the recent N are stored, never a search result or the full list.
			if (!q) return cache.withCatalogCache(RECENT_KEY, fetchRows);
			try {
				return await fetchRows();
			} catch (e) {
				if ((e as { response?: unknown } | null)?.response) throw e;
				const [recent, picked] = await Promise.all([
					cache.readCatalog<Customer[]>(RECENT_KEY),
					cache.readCatalog<Customer>("customer-selected"),
				]);
				if (!recent && !picked) throw e;
				const rows = new Map(
					[...(recent ?? []), ...(picked ? [picked] : [])].map((c) => [
						c.id,
						c,
					]),
				);
				return [...rows.values()].filter((c) => matches(q, c.name, c.phone));
			}
		},
	});
};

export const useCustomerSearchQuery = (term: string) => {
	const { canAccessApi } = useRBAC();
	return useQuery({
		...customerSearchQueryOptions(term),
		enabled: canAccessApi("GET", "/customers"),
	});
};

// --- QUERY: Get Customer By ID (/api/v1/customers/{id}) ---
// Also the picker's "selected customer outside the results": the last one is cached on the device,
// offline it falls back to that or to the recent list.
export const customerDetailQueryOptions = (id: string) =>
	queryOptions<Customer, HttpError<ErrorEnvelope>>({
		queryKey: ["customers", "detail", id],
		networkMode: "always",
		queryFn: async () => {
			const cache = await import("@/offline/catalog-cache");
			const fromRecent = async (e: unknown) => {
				const hit = (await cache.readCatalog<Customer[]>(RECENT_KEY))?.find(
					(r) => r.id === id,
				);
				if (!hit) throw e;
				return hit;
			};
			try {
				const c = await cache.withCatalogCache("customer-selected", async () =>
					toCustomer(unwrap(await customersApi.customersIdGet(id))),
				);
				// Offline, the cached "selected" entry may be an earlier pick.
				return c.id === id ? c : await fromRecent(new Error("Network Error"));
			} catch (e) {
				if ((e as { response?: unknown } | null)?.response) throw e;
				return fromRecent(e);
			}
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
				const res = await http.post("/customers", body);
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
				const res = await http.put(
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
				if (isForbiddenError(error))
					return void toast.error(t("common.forbidden.toast"), {
						id: FORBIDDEN_TOAST_ID,
					});
				if (error.response?.status === 409)
					return void toast.error(t("customers.messages.delete_has_orders"));
				const msg = error.response?.data?.message || "Unknown error";
				toast.error(t("customers.messages.delete_failed", { message: msg }));
			},
		}),
		isAllowed,
	};
};
