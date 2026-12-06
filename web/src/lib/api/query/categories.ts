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
import { categoriesApi } from "../../api/client";
import { asArray, toCategory } from "../adapters";
import type {
	InternalCategoriesCategoryResponse,
	InternalCategoriesCreateCategoryRequest,
	POSKasirInternalCommonErrorResponse,
} from "../generated";

// Gunakan tipe dari generated, atau definisikan ulang tanpa description
export type Category = InternalCategoriesCategoryResponse;

export type CategoriesListParams = {
	limit?: number;
	offset?: number;
};

// --- QUERY: Get All Categories ---
export const categoriesListQueryOptions = (params?: CategoriesListParams) =>
	queryOptions<Category[], AxiosError<POSKasirInternalCommonErrorResponse>>({
		queryKey: ["categories", "list", params],
		queryFn: async () => {
			const res = await categoriesApi.categoriesGet();
			// biome-ignore lint/suspicious/noExplicitAny: Worker envelope
			const rows = asArray((res.data as any).data).map(toCategory);
			const offset = params?.offset ?? 0;
			return rows.slice(
				offset,
				params?.limit ? offset + params.limit : undefined,
			);
		},
		placeholderData: keepPreviousData,
	});

export const useCategoriesListQuery = (params?: CategoriesListParams) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/categories");
	const query = useQuery({
		...categoriesListQueryOptions(params),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

// --- QUERY: Get Category By ID ---
export const categoryDetailQueryOptions = (id: number) =>
	queryOptions<Category, AxiosError<POSKasirInternalCommonErrorResponse>>({
		queryKey: ["categories", "detail", id],
		queryFn: async () => {
			const res = await categoriesApi.categoriesIdGet(id);
			// biome-ignore lint/suspicious/noExplicitAny: Worker envelope
			return toCategory((res.data as any).data);
		},
		enabled: !!id,
	});

export const useCategoryDetailQuery = (id: number) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/categories/{id}");
	const defaultOptions = categoryDetailQueryOptions(id);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};
export const useCreateCategoryMutation = () => {
	const qc = useQueryClient();

	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/categories");

	const mutation = useMutation<
		Category,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		InternalCategoriesCreateCategoryRequest
	>({
		mutationKey: ["categories", "create"],
		mutationFn: async (body) => {
			const res = await categoriesApi.categoriesPost(body);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["categories", "list"] });
			toast.success(i18n.t("category.create_success"));
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Gagal membuat kategori";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

// --- MUTATION: Update Category ---
export const useUpdateCategoryMutation = () => {
	const qc = useQueryClient();

	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/categories/{id}");

	const mutation = useMutation<
		Category,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: number; body: InternalCategoriesCreateCategoryRequest }
	>({
		mutationKey: ["categories", "update"],
		mutationFn: async ({ id, body }) => {
			const res = await categoriesApi.categoriesIdPut(id, body);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["categories", "list"] });
			toast.success(i18n.t("category.update_success"));
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Gagal update kategori";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

// --- MUTATION: Delete Category ---
export const useDeleteCategoryMutation = () => {
	const qc = useQueryClient();

	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("DELETE", "/categories/{id}");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		number
	>({
		mutationKey: ["categories", "delete"],
		mutationFn: async (id) => {
			const res = await categoriesApi.categoriesIdDelete(id);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["categories", "list"] });
			toast.success(i18n.t("category.delete_success"));
		},
		onError: (error) => {
			const msg = error.response?.data?.message || "Gagal menghapus kategori";
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};
