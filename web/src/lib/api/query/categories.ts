import type { CategoryCreate, ErrorEnvelope } from "@pos-kasir/shared";
import {
	keepPreviousData,
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useRBAC } from "@/lib/auth/rbac";
import i18n from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { categoriesApi } from "../../api/client";
import { asArray, type CategoryView, toCategory, unwrap } from "../adapters";
import type { HttpError } from "../http";

/** Kategori seperti yang dibaca komponen (hasil `toCategory` dari baris `Category` shared). */
export type Category = CategoryView;

export type CategoriesListParams = {
	limit?: number;
	offset?: number;
};

// --- QUERY: Get All Categories ---
export const categoriesListQueryOptions = (params?: CategoriesListParams) =>
	queryOptions<Category[], HttpError<ErrorEnvelope>>({
		queryKey: ["categories", "list", params],
		queryFn: async () => {
			const { withCatalogCache } = await import("@/offline/catalog-cache");
			const rows = await withCatalogCache("categories", async () => {
				const res = await categoriesApi.categoriesGet();
				return asArray(unwrap(res)).map(toCategory);
			});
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
	queryOptions<Category, HttpError<ErrorEnvelope>>({
		queryKey: ["categories", "detail", id],
		queryFn: async () => {
			const res = await categoriesApi.categoriesIdGet(id);
			return toCategory(unwrap(res));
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
		HttpError<ErrorEnvelope>,
		CategoryCreate
	>({
		mutationKey: ["categories", "create"],
		mutationFn: async (body) => {
			const res = await categoriesApi.categoriesPost(body);
			return unwrap(res);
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
		HttpError<ErrorEnvelope>,
		{ id: number; body: CategoryCreate }
	>({
		mutationKey: ["categories", "update"],
		mutationFn: async ({ id, body }) => {
			const res = await categoriesApi.categoriesIdPut(id, body);
			return unwrap(res);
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
		HttpError<ErrorEnvelope>,
		number
	>({
		mutationKey: ["categories", "delete"],
		mutationFn: async (id) => {
			const res = await categoriesApi.categoriesIdDelete(id);
			return unwrap(res);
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
