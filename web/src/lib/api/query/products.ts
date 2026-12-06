import {
	keepPreviousData,
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type { AxiosError } from "axios";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useRBAC } from "@/lib/auth/rbac";
import { categoriesApi, productsApi } from "../../api/client";
import { asArray, toProduct, toProductList, toStockHistory } from "../adapters";
import type {
	InternalProductsCreateProductOptionRequestStandalone,
	InternalProductsCreateProductRequest,
	InternalProductsListProductsResponse,
	InternalProductsPagedStockHistoryResponse,
	InternalProductsProductResponse,
	InternalProductsRestoreBulkRequest,
	InternalProductsUpdateProductOptionRequest,
	InternalProductsUpdateProductRequest,
	POSKasirInternalCommonErrorResponse,
} from "../generated";

export type Product = InternalProductsProductResponse;
export type ProductListResponse = InternalProductsListProductsResponse;

export type ProductsListParams = {
	limit?: number;
	page?: number;
	search?: string;
	category?: number;
};

export const productsListQueryOptions = (params?: ProductsListParams) =>
	queryOptions<
		ProductListResponse,
		AxiosError<POSKasirInternalCommonErrorResponse>
	>({
		queryKey: ["products", "list", params],
		queryFn: async () => {
			// Worker ignores page/limit/search/category: filter client-side.
			const [res, cats] = await Promise.all([
				productsApi.productsGet(),
				categoriesApi.categoriesGet(),
			]);
			return toProductList(
				// biome-ignore lint/suspicious/noExplicitAny: Worker envelope
				(res.data as any).data,
				// biome-ignore lint/suspicious/noExplicitAny: Worker envelope
				asArray((cats.data as any).data),
				params,
			);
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
	queryOptions<Product, AxiosError<POSKasirInternalCommonErrorResponse>>({
		queryKey: ["products", "detail", id],
		queryFn: async () => {
			const [res, cats] = await Promise.all([
				productsApi.productsIdGet(id),
				categoriesApi.categoriesGet(),
			]);
			// biome-ignore lint/suspicious/noExplicitAny: Worker envelope
			const { options, ...product } = (res.data as any).data;
			return toProduct(
				product,
				// biome-ignore lint/suspicious/noExplicitAny: Worker envelope
				asArray((cats.data as any).data),
				asArray(options),
			);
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
		AxiosError<POSKasirInternalCommonErrorResponse>,
		InternalProductsCreateProductRequest
	>({
		mutationKey: ["products", "create"],
		mutationFn: async (body) => {
			const res = await productsApi.productsPost(body);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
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
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string; body: InternalProductsUpdateProductRequest }
	>({
		mutationKey: ["products", "update"],
		mutationFn: async ({ id, body }) => {
			const res = await productsApi.productsIdPatch(id, body);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
		},
		onSuccess: (data) => {
			qc.invalidateQueries({ queryKey: ["products", "list"] });
			qc.invalidateQueries({ queryKey: ["products", "detail", data.id] });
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
		AxiosError<POSKasirInternalCommonErrorResponse>,
		string
	>({
		mutationKey: ["products", "delete"],
		mutationFn: async (id) => {
			const res = await productsApi.productsIdDelete(id);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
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
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ id: string; file: File }
	>({
		mutationKey: ["products", "upload-image"],
		mutationFn: async ({ id, file }) => {
			const res = await productsApi.productsIdImagePost(id, file);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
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
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{
			productId: string;
			body: InternalProductsCreateProductOptionRequestStandalone;
		}
	>({
		mutationKey: ["products", "create-option"],
		mutationFn: async ({ productId, body }) => {
			const res = await productsApi.productsProductIdOptionsPost(
				productId,
				body,
			);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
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

export const useUpdateProductOptionMutation = () => {
	const qc = useQueryClient();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi(
		"PATCH",
		"/products/{product_id}/options/{option_id}",
	);

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{
			productId: string;
			optionId: string;
			body: InternalProductsUpdateProductOptionRequest;
		}
	>({
		mutationKey: ["products", "update-option"],
		mutationFn: async ({ productId, optionId, body }) => {
			const res = await productsApi.productsProductIdOptionsOptionIdPatch(
				productId,
				optionId,
				body,
			);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
		},
		onSuccess: (_, variables) => {
			qc.invalidateQueries({
				queryKey: ["products", "detail", variables.productId],
			});
			toast.success(t("products.messages.update_variant_success"));
		},
		onError: (error) => {
			toast.error(
				error.response?.data?.message ||
					t("products.messages.update_variant_error"),
			);
		},
	});

	return { ...mutation, isAllowed };
};

export const useUploadProductOptionImageMutation = () => {
	const qc = useQueryClient();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi(
		"POST",
		"/products/{product_id}/options/{option_id}/image",
	);

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		{ productId: string; optionId: string; file: File }
	>({
		mutationKey: ["products", "upload-option-image"],
		mutationFn: async ({ productId, optionId, file }) => {
			const res = await productsApi.productsProductIdOptionsOptionIdImagePost(
				productId,
				optionId,
				file,
			);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
		},
		onSuccess: (_, variables) => {
			qc.invalidateQueries({
				queryKey: ["products", "detail", variables.productId],
			});
			toast.success(t("products.messages.upload_variant_image_success"));
		},
		onError: (error) => {
			toast.error(
				error.response?.data?.message ||
					t("products.messages.upload_variant_image_error"),
			);
		},
	});

	return { ...mutation, isAllowed };
};

export const trashProductsListQueryOptions = (
	params?: ProductsListParams,
	enabled: boolean = true,
) =>
	queryOptions<
		ProductListResponse,
		AxiosError<POSKasirInternalCommonErrorResponse>
	>({
		queryKey: ["products", "trash", params],
		queryFn: async () => {
			const [res, cats] = await Promise.all([
				productsApi.productsTrashGet(),
				categoriesApi.categoriesGet(),
			]);
			return toProductList(
				// biome-ignore lint/suspicious/noExplicitAny: Worker envelope
				(res.data as any).data,
				// biome-ignore lint/suspicious/noExplicitAny: Worker envelope
				asArray((cats.data as any).data),
				params,
			);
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
		AxiosError<POSKasirInternalCommonErrorResponse>,
		string
	>({
		mutationKey: ["products", "restore"],
		mutationFn: async (id) => {
			const res = await productsApi.productsTrashIdRestorePost(id);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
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

export const useRestoreBulkProductMutation = () => {
	const qc = useQueryClient();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/products/trash/restore-bulk");

	const mutation = useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		AxiosError<POSKasirInternalCommonErrorResponse>,
		InternalProductsRestoreBulkRequest
	>({
		mutationKey: ["products", "restore-bulk"],
		mutationFn: async (body) => {
			const res = await productsApi.productsTrashRestoreBulkPost(body);
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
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
	queryOptions<
		InternalProductsPagedStockHistoryResponse,
		AxiosError<POSKasirInternalCommonErrorResponse>
	>({
		queryKey: ["products", "stock-history", productId, params],
		queryFn: async () => {
			const res = await productsApi.productsIdStockHistoryGet(productId);
			// biome-ignore lint/suspicious/noExplicitAny: Worker envelope
			return toStockHistory((res.data as any).data, params);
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
