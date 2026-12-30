import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { InfiniteScrollSentinel } from "@/components/InfiniteScrollSentinel";
import { ListArea, prefetchList } from "@/components/ListArea";
import { NewPagination } from "@/components/pagination.tsx";
import { ProductFilters } from "@/components/products/ProductFilters";
import { ProductFormDialog } from "@/components/products/ProductFormDialog";
import { ProductGridView } from "@/components/products/ProductGridView";
import { ProductHeader } from "@/components/products/ProductHeader";
import { ProductTable } from "@/components/products/ProductTable";
import { validateProductsSearch } from "@/components/products/searchSchema";
import { FloatingActionButton } from "@/components/ui/fab";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useDebounce } from "@/hooks/use-debounce";
import { useCategoriesListQuery } from "@/lib/api/query/categories";
import {
	type Product,
	productsListQueryOptions,
	useCreateProductMutation,
	useRestoreProductMutation,
	useTrashProductsListQuery,
} from "@/lib/api/query/products";
import { guardRoute } from "@/lib/auth/route-guard";

export const Route = createFileRoute("/$locale/_dashboard/product")({
	beforeLoad: guardRoute("/$locale/product"),
	validateSearch: validateProductsSearch,

	loaderDeps: ({ search }) => ({
		page: search.page,
		limit: search.limit,
		search: search.search,
		category: search.category,
		tab: search.tab,
	}),

	loader: ({ context: { queryClient }, deps, cause }) => {
		return prefetchList(
			queryClient.ensureQueryData(
				productsListQueryOptions({
					limit: deps.limit,
					page: deps.page,
					search: deps.search,
					category: deps.category,
				}),
			),
			cause,
		);
	},

	component: ProductsPage,
});

function ProductsPage() {
	const { t } = useTranslation();
	const navigate = useNavigate({ from: Route.fullPath });
	const searchParams = Route.useSearch();
	const createMutation = useCreateProductMutation();

	const productsQuery = useQuery(
		productsListQueryOptions({
			limit: searchParams.limit,
			page: searchParams.page,
			search: searchParams.search,
			category: searchParams.category,
		}),
	);

	// a role with product.read but no category read key gets no filter list instead of an error
	const { data: categoriesData } = useCategoriesListQuery();
	const categories = Array.isArray(categoriesData)
		? categoriesData
		: // biome-ignore lint/suspicious/noExplicitAny: legacy any
			(categoriesData as any)?.data || [];

	const products = productsQuery.data?.products || [];
	const pagination = productsQuery.data?.pagination || {};
	const currentPage = pagination.current_page || searchParams.page || 1;
	const totalPage = pagination.total_page || 1;

	const [accumulatedProducts, setAccumulatedProducts] = useState<Product[]>([]);

	useEffect(() => {
		if (!productsQuery.data?.products) return;
		if (currentPage <= 1) {
			setAccumulatedProducts(productsQuery.data.products);
			return;
		}
		setAccumulatedProducts((prev) => {
			const seen = new Set(prev.map((p) => p.id));
			const next = [...prev];
			for (const p of productsQuery.data.products) {
				if (!p.id || !seen.has(p.id)) {
					next.push(p);
				}
			}
			return next;
		});
	}, [currentPage, productsQuery.data?.products]);

	const mobileProducts =
		accumulatedProducts.length > 0 ? accumulatedProducts : products;

	const trashProductsQuery = useTrashProductsListQuery({
		limit: searchParams.limit,
		page: searchParams.page,
		search: searchParams.search,
		category: searchParams.category,
	});
	const canReadTrash = trashProductsQuery.isAllowed;
	const trashProducts = trashProductsQuery.data?.products || [];
	const trashPagination = trashProductsQuery.data?.pagination || {};

	const restoreMutation = useRestoreProductMutation();

	const currentTab = searchParams.tab || "active";

	const [isDialogOpen, setIsDialogOpen] = useState(false);
	const [viewMode, setViewMode] = useState<"list" | "grid">("grid");

	const [searchTerm, setSearchTerm] = useState(searchParams.search || "");
	const debouncedSearch = useDebounce(searchTerm, 500);

	useEffect(() => {
		if (debouncedSearch !== (searchParams.search || "")) {
			navigate({
				to: ".",
				search: (prev) => ({
					...prev,
					search: debouncedSearch || undefined,
					page: 1,
				}),
				replace: true,
			});
		}
	}, [debouncedSearch, navigate, searchParams.search]);

	const handleFilterCategory = (value: string) => {
		navigate({
			to: ".",
			search: (prev) => ({
				...prev,
				category: value === "all" ? undefined : Number(value),
				page: 1,
			}),
		});
	};

	const handlePageChange = useCallback(
		(newPage: number) => {
			navigate({ to: ".", search: (prev) => ({ ...prev, page: newPage }) });
		},
		[navigate],
	);

	const handleLoadMore = useCallback(() => {
		if (currentPage < totalPage) {
			handlePageChange(currentPage + 1);
		}
	}, [currentPage, totalPage, handlePageChange]);

	const openCreateModal = () => setIsDialogOpen(true);

	const canCreate = createMutation.isAllowed;
	const canRestore = restoreMutation.isAllowed;

	const onRestoreHandler = canRestore
		? (p: Product) => p.id && restoreMutation.mutate(p.id)
		: undefined;

	return (
		<div className="flex flex-col gap-6 pb-20 md:pb-0">
			<ProductHeader
				canCreate={canCreate}
				openCreateModal={openCreateModal}
				t={t}
			/>

			<Tabs
				value={currentTab}
				onValueChange={(v) => {
					navigate({
						search: (prev) => ({
							...prev,
							tab: v as "active" | "trash",
							page: 1,
						}),
					});
				}}
				className="w-full"
			>
				<ProductFilters
					trashCount={trashPagination.total_data || 0}
					viewMode={viewMode}
					onViewModeChange={setViewMode}
					searchTerm={searchTerm}
					onSearchChange={setSearchTerm}
					category={searchParams.category}
					categories={categories}
					onCategoryChange={handleFilterCategory}
					t={t}
					canReadTrash={canReadTrash}
				/>

				<TabsContent value="active">
					<ListArea query={productsQuery}>
						<div className="space-y-4">
							<div className="md:hidden">
								{viewMode === "list" ? (
									<ProductTable
										products={mobileProducts}
										emptyMessage={t("products.table.empty")}
										t={t}
									/>
								) : (
									<ProductGridView
										products={mobileProducts}
										emptyMessage={t("products.table.empty")}
										t={t}
									/>
								)}

								<InfiniteScrollSentinel
									hasMore={currentPage < totalPage}
									isLoading={productsQuery.isFetching}
									onLoadMore={handleLoadMore}
								/>
							</div>

							<div className="hidden md:block space-y-4">
								{viewMode === "list" ? (
									<ProductTable
										products={products}
										emptyMessage={t("products.table.empty")}
										t={t}
									/>
								) : (
									<ProductGridView
										products={products}
										emptyMessage={t("products.table.empty")}
										t={t}
									/>
								)}

								{products.length > 0 && (
									<NewPagination
										pagination={pagination}
										onClickPrev={() =>
											handlePageChange((pagination.current_page || 1) - 1)
										}
										onClickNext={() =>
											handlePageChange((pagination.current_page || 1) + 1)
										}
									/>
								)}
							</div>
						</div>
					</ListArea>
				</TabsContent>

				{canReadTrash && (
					<TabsContent value="trash" className="space-y-4">
						{viewMode === "list" ? (
							<ProductTable
								products={trashProducts}
								emptyMessage={t("products.table.empty_trash")}
								isTrash={true}
								canRestore={canRestore}
								onRestore={onRestoreHandler}
								t={t}
							/>
						) : (
							<ProductGridView
								products={trashProducts}
								emptyMessage={t("products.table.empty_trash")}
								onRestore={onRestoreHandler}
								t={t}
							/>
						)}

						{trashProducts.length > 0 && (
							<NewPagination
								pagination={trashPagination}
								onClickPrev={() =>
									handlePageChange((trashPagination.current_page || 1) - 1)
								}
								onClickNext={() =>
									handlePageChange((trashPagination.current_page || 1) + 1)
								}
							/>
						)}
					</TabsContent>
				)}
			</Tabs>

			{canCreate && currentTab === "active" && (
				<FloatingActionButton
					label={t("products.add_button")}
					onClick={openCreateModal}
				/>
			)}

			<ProductFormDialog
				open={isDialogOpen}
				onOpenChange={setIsDialogOpen}
				productToEdit={null}
				categories={categories}
			/>
		</div>
	);
}
