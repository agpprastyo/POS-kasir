import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Loader2, Package, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { z } from "zod";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { categoriesListQueryOptions } from "@/lib/api/query/categories";
import {
	useDeleteProductMutation,
	useProductDetailQuery,
	useUpdateProductMutation,
} from "@/lib/api/query/products";
import { formatRupiah } from "@/lib/utils";
import { ProductFormDialog } from "./ProductFormDialog";
import { StockHistoryTable } from "./StockHistoryTable";
import type { productsSearchSchema } from "./searchSchema";

type ListSearch = z.infer<typeof productsSearchSchema>;

export function ProductDetail({
	id,
	search,
}: {
	id: string;
	search: ListSearch;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { data: product, isLoading, isError } = useProductDetailQuery(id);
	const { isAllowed: canEdit } = useUpdateProductMutation();
	const deleteMutation = useDeleteProductMutation();
	const canDelete = deleteMutation.isAllowed;
	const { data: categoriesData } = useSuspenseQuery(
		categoriesListQueryOptions(),
	);
	const categories = Array.isArray(categoriesData)
		? categoriesData
		: // biome-ignore lint/suspicious/noExplicitAny: legacy any
			(categoriesData as any)?.data || [];

	const [isEditOpen, setIsEditOpen] = useState(false);
	const [isDeleteOpen, setIsDeleteOpen] = useState(false);

	const backToList = () =>
		navigate({
			to: "/$locale/product",
			params: (prev) => ({ locale: (prev as { locale: string }).locale }),
			search,
		});

	const handleDelete = (e: React.MouseEvent) => {
		e.preventDefault();
		deleteMutation.mutate(id, {
			onSuccess: () => {
				setIsDeleteOpen(false);
				backToList();
			},
		});
	};

	const back = (
		<Button variant="outline" asChild className="self-start">
			<Link
				to="/$locale/product"
				params={(prev) => ({ locale: (prev as { locale: string }).locale })}
				search={search}
			>
				<ArrowLeft className="mr-2 h-4 w-4" /> {t("products.detail.back")}
			</Link>
		</Button>
	);

	if (isLoading) {
		return (
			<div className="flex flex-col gap-6">
				{back}
				<Skeleton className="h-8 w-64 max-w-full" />
				<Skeleton className="h-40 w-full" />
			</div>
		);
	}

	if (isError || !product) {
		return (
			<div className="flex flex-col gap-4">
				{back}
				<h1 className="text-2xl font-bold tracking-tight font-heading">
					{t("products.detail.not_found")}
				</h1>
				<p className="text-muted-foreground">
					{t("products.detail.not_found_desc")}
				</p>
			</div>
		);
	}

	const options = product.options ?? [];

	return (
		<div className="flex flex-col gap-6">
			{back}

			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0 flex-1">
					<h1 className="text-2xl font-bold tracking-tight font-heading break-words">
						{product.name}
					</h1>
					<div className="mt-1 flex flex-wrap gap-1">
						{(product.categories ?? []).length > 0 ? (
							// biome-ignore lint/suspicious/noExplicitAny: legacy any
							(product.categories as any[]).map((c) => (
								<Badge key={c.id} variant="outline">
									{c.name}
								</Badge>
							))
						) : (
							<span className="text-sm text-muted-foreground">
								{t("products.card.uncategorized")}
							</span>
						)}
					</div>
				</div>
				<div className="flex flex-wrap gap-2">
					{canEdit && (
						<Button onClick={() => setIsEditOpen(true)}>
							<Pencil className="mr-2 h-4 w-4" /> {t("products.actions.edit")}
						</Button>
					)}
					{canDelete && (
						<Button
							variant="outline"
							className="text-destructive"
							onClick={() => setIsDeleteOpen(true)}
						>
							<Trash2 className="mr-2 h-4 w-4" /> {t("products.actions.delete")}
						</Button>
					)}
				</div>
			</div>

			<div className="flex flex-col gap-6 sm:flex-row">
				<div className="flex aspect-square w-full max-w-48 shrink-0 items-center justify-center border bg-secondary/20">
					{product.image_url ? (
						<img
							src={product.image_url}
							alt={product.name}
							className="h-full w-full object-cover"
						/>
					) : (
						<Package
							className="h-10 w-10 text-muted-foreground/40"
							strokeWidth={1}
						/>
					)}
				</div>
				<dl className="grid min-w-0 flex-1 grid-cols-2 content-start gap-4 lg:grid-cols-3">
					<div>
						<dt className="text-sm text-muted-foreground">
							{t("products.form.price")}
						</dt>
						<dd className="font-mono">{formatRupiah(product.price || 0)}</dd>
					</div>
					<div>
						<dt className="text-sm text-muted-foreground">
							{t("products.form.cost_price")}
						</dt>
						<dd className="font-mono">
							{formatRupiah(product.cost_price || 0)}
						</dd>
					</div>
					<div>
						<dt className="text-sm text-muted-foreground">
							{t("products.form.stock")}
						</dt>
						<dd>
							<Badge
								variant={
									product.stock && product.stock > 0
										? "secondary"
										: "destructive"
								}
							>
								{product.stock}
							</Badge>
						</dd>
					</div>
				</dl>
			</div>

			<section className="flex flex-col gap-2">
				<h2 className="text-lg font-semibold">{t("products.form.variants")}</h2>
				{options.length === 0 ? (
					<p className="text-sm text-muted-foreground">
						{t("products.form.no_variants")}
					</p>
				) : (
					<ul className="divide-y border">
						{options.map((o) => (
							<li
								key={o.id}
								className="flex items-center justify-between gap-3 p-3 text-sm"
							>
								<span className="min-w-0 break-words">{o.name}</span>
								<span className="shrink-0 font-mono">
									+{formatRupiah(o.additional_price || 0)}
								</span>
							</li>
						))}
					</ul>
				)}
			</section>

			<section className="flex flex-col gap-2">
				<h2 className="text-lg font-semibold">
					{t("products.detail.history")}
				</h2>
				<StockHistoryTable productId={id} />
			</section>

			<ProductFormDialog
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				productToEdit={product}
				categories={categories}
			/>

			<AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{t("products.actions.delete_title")}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{t("products.actions.delete_desc")}{" "}
							<span className="font-semibold text-foreground">
								"{product.name}"
							</span>
							?{t("products.actions.delete_desc_2")}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={deleteMutation.isPending}>
							{t("products.actions.cancel")}
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDelete}
							disabled={deleteMutation.isPending}
							className="bg-destructive hover:bg-destructive/90 focus:ring-destructive"
						>
							{deleteMutation.isPending ? (
								<>
									<Loader2 className="mr-2 h-4 w-4 animate-spin" />{" "}
									{t("products.actions.deleting")}
								</>
							) : (
								t("products.actions.delete_confirm")
							)}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
