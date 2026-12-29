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

export interface IngredientRow {
	id: string;
	name: string;
	unit: string;
	stock: number;
	costPerUnit: number;
	minStock: number;
	createdAt: string;
	updatedAt: string;
}

export interface CreateIngredientInput {
	name: string;
	unit: string;
	stock?: number;
	costPerUnit?: number;
	minStock?: number;
}

export const ingredientsListQueryOptions = () =>
	queryOptions<IngredientRow[], HttpError<ErrorEnvelope>>({
		queryKey: ["ingredients", "list"],
		queryFn: async () => unwrap(await http.get("/ingredients")),
	});

export const useIngredientsQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/ingredients");
	const query = useQuery({
		...ingredientsListQueryOptions(),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const useCreateIngredientMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/ingredients");
	const mutation = useMutation<unknown, HttpError, CreateIngredientInput>({
		mutationKey: ["ingredients", "create"],
		mutationFn: async (body) => unwrap(await http.post("/ingredients", body)),
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["ingredients"] });
			toast.success(i18n.t("ingredients.messages.create_success"));
		},
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("ingredients.messages.failed"),
			),
	});
	return { ...mutation, isAllowed };
};

export const useDeleteIngredientMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("DELETE", "/ingredients/{id}");
	const mutation = useMutation<unknown, HttpError, string>({
		mutationKey: ["ingredients", "delete"],
		mutationFn: async (id) =>
			unwrap(await http.delete(`/ingredients/${encodeURIComponent(id)}`)),
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["ingredients"] });
			toast.success(i18n.t("ingredients.messages.delete_success"));
		},
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("ingredients.messages.failed"),
			),
	});
	return { ...mutation, isAllowed };
};
