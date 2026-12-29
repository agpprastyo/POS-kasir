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

export interface SupplierRow {
	id: string;
	name: string;
	phone: string | null;
	email: string | null;
	address: string | null;
	note: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface CreateSupplierInput {
	name: string;
	phone?: string;
	email?: string;
	address?: string;
	note?: string;
}

export const suppliersListQueryOptions = () =>
	queryOptions<SupplierRow[], HttpError<ErrorEnvelope>>({
		queryKey: ["suppliers", "list"],
		queryFn: async () => unwrap(await http.get("/suppliers")),
	});

export const useSuppliersQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/suppliers");
	const query = useQuery({
		...suppliersListQueryOptions(),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const useCreateSupplierMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/suppliers");
	const mutation = useMutation<unknown, HttpError, CreateSupplierInput>({
		mutationKey: ["suppliers", "create"],
		mutationFn: async (body) => unwrap(await http.post("/suppliers", body)),
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["suppliers"] });
			toast.success(i18n.t("suppliers.messages.create_success"));
		},
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("suppliers.messages.failed"),
			),
	});
	return { ...mutation, isAllowed };
};

export const useDeleteSupplierMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("DELETE", "/suppliers/{id}");
	const mutation = useMutation<unknown, HttpError, string>({
		mutationKey: ["suppliers", "delete"],
		mutationFn: async (id) =>
			unwrap(await http.delete(`/suppliers/${encodeURIComponent(id)}`)),
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["suppliers"] });
			toast.success(i18n.t("suppliers.messages.delete_success"));
		},
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("suppliers.messages.failed"),
			),
	});
	return { ...mutation, isAllowed };
};
