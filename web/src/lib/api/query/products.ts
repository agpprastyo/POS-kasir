import type {
	ErrorEnvelope,
	ProductCreate,
	ProductOptionCreate,
	ProductUpdate,
} from "@lokakas/shared";
import {
	keepPreviousData,
	type QueryClient,
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { hasApiAccess, useRBAC } from "@/lib/auth/rbac";
import { toast } from "@/lib/toast";
import { categoriesApi, http, productsApi } from "../../api/client";
import {
	asArray,
	type Pagination,
	type ProductView,
	toProduct,
	toProductList,
	toStockHistory,
	unwrap,
} from "../adapters";
import type { HttpError } from "../http";
import { meQueryOptions } from "./auth";

/** Produk seperti yang dibaca komponen (hasil `toProduct` dari baris `Product` shared). */
export type Product = Partial<ProductView>;
export type ProductOptionView = NonNullable<Product["options"]>[number];
export type ProductListResponse = {
	products: Product[];
	pagination: Partial<Pagination>;
};
export type StockHistoryResponse = ReturnType<typeof toStockHistory>;
export type StockHistoryItem = StockHistoryResponse["history"][number];

export type ProductsListParams = {
	limit?: number;
	page?: number;
	search?: string;
	category?: number;
};

/** Category names are decoration here: a role without a category read key gets none instead of a 403 that fails the product fetch. */
const readCategories = async (client: QueryClient) =>
	hasApiAccess(
		client.getQueryData(meQueryOptions().queryKey),
		"GET",
		"/categories",
	)
		? asArray(unwrap(await categoriesApi.categoriesGet()))
		: [];

export const productsListQueryOptions = (params?: ProductsListParams) =>
	queryOptions<ProductListResponse, HttpError<ErrorEnvelope>>({
		queryKey: ["products", "list", params],
		retryOnMount: false,
		queryFn: async ({ client }) => {
			// Worker ignores page/limit/search/category: filter client-side.
			// The raw payload is cached (#317) so offline it still filters here.
			const { withCatalogCache } = await import("@/offline/catalog-cache");
			const raw = await withCatalogCache("products", async () => {
				const [res, cats] = await Promise.all([
					productsApi.productsGet(),
					readCategories(client),
				]);
				return { products: unwrap(res), categories: cats };
			});
			return toProductList(raw.products, raw.categories, params);
		},
		placeholderData: keepPreviousData,
	});

export const useProductsListQuery = (params?: ProductsListParams) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/products");
	const query = useQuery({
		...productsListQueryOptions(params),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export const productDetailQueryOptions = (id: string) =>
	queryOptions<Product, HttpError<ErrorEnvelope>>({
		queryKey: ["products", "detail", id],
		// Offline the default networkMode pauses the fetch, so the catalog-cache
		// fallback below would never run (#497).
		networkMode: "always",
		queryFn: async ({ client }) => {
			// Cached per product so an offline sale can still pick its variant.
			const { withCatalogCache } = await import("@/offline/catalog-cache");
			return withCatalogCache(`product-${id}`, async () => {
				const [res, cats] = await Promise.all([
					productsApi.productsIdGet(id),
					readCategories(client),
				]);
				const { options, ...product } = unwrap(res);
				return toProduct(product, cats, asArray(options));
			});
		},
		enabled: !!id,
	});

export const useProductDetailQuery = (id: string) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/products/{id}");
	const defaultOptions = productDetailQueryOptions(id);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const useCreateProductMutation = () => {
	const qc = useQueryClient();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/products");

	const mutation = useMutation<
		Product,
		HttpError<ErrorEnvelope>,
		ProductCreate
	>({
		mutationKey: ["products", "create"],
		mutationFn: async (body) => {
			const res = await http.post("/products", body);
			return unwrap(res);
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["products", "list"] });
			toast.success(t("products.messages.create_success"));
		},
		onError: (error) => {
			const msg =
				error.response?.data?.message || t("products.messages.create_error");
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useUpdateProductMutation = () => {
	const qc = useQueryClient();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PATCH", "/products/{id}");

	const mutation = useMutation<
		Product,
		HttpError<ErrorEnvelope>,
		{ id: string; body: ProductUpdate }
	>({
		mutationKey: ["products", "update"],
		mutationFn: async ({ id, body }) => {
			const res = await http.patch(`/products/${encodeURIComponent(id)}`, body);
			return unwrap(res);
		},
		onSuccess: (_, { id }) => {
			qc.invalidateQueries({ queryKey: ["products", "list"] });
			qc.invalidateQueries({ queryKey: ["products", "detail", id] });
			qc.invalidateQueries({ queryKey: ["products", "stock-history", id] });
			toast.success(t("products.messages.update_success"));
		},
		onError: (error) => {
			const msg =
				error.response?.data?.message || t("products.messages.update_error");
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useDeleteProductMutation = () => {
	const qc = useQueryClient();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("DELETE", "/products/{id}");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		HttpError<ErrorEnvelope>,
		string
	>({
		mutationKey: ["products", "delete"],
		mutationFn: async (id) => {
			const res = await productsApi.productsIdDelete(id);
			return unwrap(res);
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["products", "list"] });
			toast.success(t("products.messages.delete_success"));
		},
		onError: (error) => {
			const msg =
				error.response?.data?.message || t("products.messages.delete_error");
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useUploadProductImageMutation = () => {
	const qc = useQueryClient();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/products/{id}/image");

	const mutation = useMutation<
		Product,
		HttpError<ErrorEnvelope>,
		{ id: string; file: File }
	>({
		mutationKey: ["products", "upload-image"],
		mutationFn: async ({ id, file }) => {
			const res = await productsApi.productsIdImagePost(id, file);
			return unwrap(res);
		},
		onSuccess: (data) => {
			qc.invalidateQueries({ queryKey: ["products", "list"] });
			qc.invalidateQueries({ queryKey: ["products", "detail", data.id] });
			toast.success(t("products.messages.upload_image_success"));
		},
		onError: (error) => {
			const msg =
				error.response?.data?.message ||
				t("products.messages.upload_image_error");
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export const useCreateProductOptionMutation = () => {
	const qc = useQueryClient();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/products/{product_id}/options");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		HttpError<ErrorEnvelope>,
		{
			productId: string;
			body: ProductOptionCreate;
		}
	>({
		mutationKey: ["products", "create-option"],
		mutationFn: async ({ productId, body }) => {
			const res = await http.post(
				`/products/${encodeURIComponent(productId)}/options`,
				body,
			);
			return unwrap(res);
		},
		onSuccess: (_, variables) => {
			qc.invalidateQueries({
				queryKey: ["products", "detail", variables.productId],
			});
			qc.invalidateQueries({ queryKey: ["products", "list"] });
			toast.success(t("products.messages.create_variant_success"));
		},
		onError: (error) => {
			toast.error(
				error.response?.data?.message ||
					t("products.messages.create_variant_error"),
			);
		},
	});

	return { ...mutation, isAllowed };
};

export const trashProductsListQueryOptions = (
	params?: ProductsListParams,
	enabled: boolean = true,
) =>
	queryOptions<ProductListResponse, HttpError<ErrorEnvelope>>({
		queryKey: ["products", "trash", params],
		queryFn: async () => {
			const [res, cats] = await Promise.all([
				productsApi.productsTrashGet(),
				categoriesApi.categoriesGet(),
			]);
			return toProductList(unwrap(res), asArray(unwrap(cats)), params);
		},
		placeholderData: keepPreviousData,
		enabled,
	});

export const useTrashProductsListQuery = (params?: ProductsListParams) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/products/trash");

	const query = useQuery(trashProductsListQueryOptions(params, isAllowed));
	return { ...query, isAllowed };
};

export const useRestoreProductMutation = () => {
	const qc = useQueryClient();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/products/trash/{id}/restore");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		HttpError<ErrorEnvelope>,
		string
	>({
		mutationKey: ["products", "restore"],
		mutationFn: async (id) => {
			const res = await productsApi.productsTrashIdRestorePost(id);
			return unwrap(res);
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: ["products", "list"] });
			qc.invalidateQueries({ queryKey: ["products", "trash"] });
			toast.success(t("products.messages.restore_success"));
		},
		onError: (error) => {
			const msg =
				error.response?.data?.message || t("products.messages.restore_error");
			toast.error(msg);
		},
	});

	return { ...mutation, isAllowed };
};

export type StockHistoryParams = {
	page?: number;
	limit?: number;
};

export const stockHistoryQueryOptions = (
	productId: string,
	params?: StockHistoryParams,
) =>
	queryOptions<StockHistoryResponse, HttpError<ErrorEnvelope>>({
		queryKey: ["products", "stock-history", productId, params],
		queryFn: async () => {
			const res = await productsApi.productsIdStockHistoryGet(productId);
			return toStockHistory(unwrap(res), params);
		},
		enabled: !!productId,
		placeholderData: keepPreviousData,
	});

export const useStockHistoryQuery = (
	productId: string,
	params?: StockHistoryParams,
) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/products/{id}/stock-history");
	const defaultOptions = stockHistoryQueryOptions(productId, params);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export interface CsvImportResult {
	created: number;
	updated: number;
	errors: Array<{ row: number; message: string }>;
}

export async function exportProductsCsv(): Promise<void> {
	const res = await http.get<string>("/products/export");
	const blob = new Blob([res.data], { type: "text/csv;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = "products.csv";
	document.body.appendChild(a);
	a.click();
	a.remove();
	URL.revokeObjectURL(url);
}

export const useImportProductsCsvMutation = () => {
	const qc = useQueryClient();
	return useMutation<
		CsvImportResult,
		HttpError<ErrorEnvelope>,
		{ csv: string; upsertBySku?: boolean }
	>({
		mutationFn: async (body) => {
			const res = await http.post("/products/import", body);
			return unwrap(res) as CsvImportResult;
		},
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["products"] });
			await qc.invalidateQueries({ queryKey: ["categories"] });
		},
	});
};
