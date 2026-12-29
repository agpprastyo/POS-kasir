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

export interface CustomerGroupRow {
	id: string;
	name: string;
	description: string | null;
	discountType: "percentage" | "fixed";
	discountValue: number;
	createdAt: string;
	updatedAt: string;
}

export interface CreateCustomerGroupInput {
	name: string;
	description?: string;
	discountType: "percentage" | "fixed";
	discountValue: number;
}

export const customerGroupsListQueryOptions = () =>
	queryOptions<CustomerGroupRow[], HttpError<ErrorEnvelope>>({
		queryKey: ["customer-groups", "list"],
		queryFn: async () => unwrap(await http.get("/customer-groups")),
	});

export const useCustomerGroupsQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/customer-groups");
	const query = useQuery({
		...customerGroupsListQueryOptions(),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const useCreateCustomerGroupMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/customer-groups");
	const mutation = useMutation<unknown, HttpError, CreateCustomerGroupInput>({
		mutationKey: ["customer-groups", "create"],
		mutationFn: async (body) =>
			unwrap(await http.post("/customer-groups", body)),
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["customer-groups"] });
			toast.success(i18n.t("customer_groups.messages.create_success"));
		},
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("customer_groups.messages.failed"),
			),
	});
	return { ...mutation, isAllowed };
};

export const useDeleteCustomerGroupMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("DELETE", "/customer-groups/{id}");
	const mutation = useMutation<unknown, HttpError, string>({
		mutationKey: ["customer-groups", "delete"],
		mutationFn: async (id) =>
			unwrap(await http.delete(`/customer-groups/${encodeURIComponent(id)}`)),
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["customer-groups"] });
			toast.success(i18n.t("customer_groups.messages.delete_success"));
		},
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("customer_groups.messages.failed"),
			),
	});
	return { ...mutation, isAllowed };
};
