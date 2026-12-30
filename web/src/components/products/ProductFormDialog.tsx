import type { ErrorEnvelope } from "@lokakas/shared";
import { useForm, useStore } from "@tanstack/react-form";
import { ImageIcon, Loader2, Plus, Trash } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PREFILL } from "@/components/common/DiscardGuard";
import { FormSheet } from "@/components/common/FormSheet.tsx";
import { ImageCropperDialog } from "@/components/common/ImageCropperDialog.tsx";
import { productFormSchema } from "@/components/products/formSchema";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label.tsx";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useImageCropper } from "@/hooks/use-image-cropper.ts";
import { toProductPayload } from "@/lib/api/adapters";
import type { HttpError } from "@/lib/api/http";
import {
	type Product,
	useCreateProductMutation,
	useCreateProductOptionMutation,
	useProductDetailQuery,
	useUpdateProductMutation,
	useUploadProductImageMutation,
} from "@/lib/api/query/products";
import { toast } from "@/lib/toast";
import { formatNumber } from "@/lib/utils";

interface VariantItem {
	id?: string;
	name: string;
	additional_price: number;
	group_name?: string;
	stock?: number | null;
	isNew?: boolean;
}

export function ProductFormDialog({
	open,
	onOpenChange,
	productToEdit,
	categories,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	productToEdit: Product | null;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	categories: any[];
}) {
	const { t } = useTranslation();
	const createMutation = useCreateProductMutation();
	const updateMutation = useUpdateProductMutation();
	const uploadImageMutation = useUploadProductImageMutation();

	const createOptionMutation = useCreateProductOptionMutation();

	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	const formatError = (errors: any[]) => {
		if (!errors || errors.length === 0) return null;
		return errors
			.map((err) =>
				typeof err === "object"
					? // biome-ignore lint/suspicious/noExplicitAny: legacy any
						((err as any).message ?? JSON.stringify(err))
					: String(err),
			)
			.join(", ");
	};

	const { data: detailProduct, isLoading: isLoadingDetail } =
		useProductDetailQuery(productToEdit?.id || "");

	const cropper = useImageCropper();

	// Edit: the form only mounts once the detail has loaded, after FormSheet already
	// picked an initial focus. Move focus to the name field then, unless the user is typing.
	useEffect(() => {
		if (!open || (productToEdit && isLoadingDetail)) return;
		const active = document.activeElement;
		if (active?.matches("input, textarea, select, [role=combobox]")) return;
		document.getElementById("name")?.focus();
	}, [open, productToEdit, isLoadingDetail]);

	const form = useForm({
		defaultValues: {
			name: "",
			categoryIds: [] as number[],
			price: 0,
			costPrice: 0,
			stock: 0,
			barcode: "",
			sku: "",
		} as {
			name: string;
			categoryIds: number[];
			price: number;
			costPrice: number;
			stock: number;
			barcode?: string | null;
			sku?: string | null;
		},
		validators: {
			onChange: productFormSchema({
				name: t("products.form.error_name_required"),
				category: t("products.form.error_category"),
			}),
		},
		onSubmit: async ({ value }) => {
			try {
				let productId = productToEdit?.id;

				if (productToEdit && productId) {
					await updateMutation.mutateAsync({
						id: productId,
						body: toProductPayload(value, {
							barcode: detailProduct?.barcode ?? productToEdit.barcode,
							sku: detailProduct?.sku ?? productToEdit.sku,
						}),
					});
				} else {
					const newProduct = await createMutation.mutateAsync(
						toProductPayload(value),
					);
					productId = newProduct.id;
				}

				if (selectedFile && productId) {
					await uploadImageMutation.mutateAsync({
						id: productId,
						file: selectedFile,
					});
				}

				// Handle Variants
				if (productId) {
					for (const variant of variants) {
						// ponytail: Worker has no PATCH option / option image routes, so
						// saved options are read-only in the form and only new ones are sent.
						if (variant.isNew && variant.name) {
							await createOptionMutation.mutateAsync({
								productId,
								body: {
									name: variant.name,
									additionalPrice: Number(variant.additional_price),
									groupName: variant.group_name?.trim() || undefined,
									stock:
										variant.stock !== undefined && variant.stock !== null
											? Number(variant.stock)
											: undefined,
								},
							});
						}
					}
				}

				form.reset();
				onOpenChange(false);
				toast.success(
					productToEdit
						? t("products.form.success_update")
						: t("products.form.success_create"),
				);
			} catch (error) {
				// 409 "Barcode|SKU already exists": show it on the field, not only as a toast.
				const e = error as HttpError<ErrorEnvelope>;
				if (e.response?.status === 409) {
					const msg = e.response.data?.message ?? "";
					setCodeError({ [/sku/i.test(msg) ? "sku" : "barcode"]: msg });
				}
				console.error(error);
			}
		},
	});
	const [codeError, setCodeError] = useState<{
		barcode?: string;
		sku?: string;
	}>({});
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [preview, setPreview] = useState<string | null>(null);
	const [variants, setVariants] = useState<VariantItem[]>([]);

	const fileInputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (open) {
			// Need setTimeout to ensure form is fully mounted before resetting values in Tanstack Form
			setTimeout(() => {
				if (productToEdit) {
					form.reset();
					form.setFieldValue(
						"name",
						detailProduct?.name ?? productToEdit.name ?? "",
						PREFILL,
					);
					form.setFieldValue(
						"categoryIds",
						(detailProduct?.categories?.map((c) => Number(c.id)) ??
							// biome-ignore lint/suspicious/noExplicitAny: legacy any
							(productToEdit as any).categories?.map((c: any) =>
								Number(c.id),
							) ??
							[]) as number[],
						PREFILL,
					);
					form.setFieldValue(
						"price",
						detailProduct?.price ?? productToEdit.price ?? 0,
						PREFILL,
					);
					form.setFieldValue(
						"costPrice",
						detailProduct?.cost_price ?? productToEdit.cost_price ?? 0,
						PREFILL,
					);
					form.setFieldValue(
						"stock",
						detailProduct?.stock ?? productToEdit.stock ?? 0,
						PREFILL,
					);
					form.setFieldValue(
						"barcode",
						detailProduct?.barcode ?? productToEdit.barcode ?? "",
						PREFILL,
					);
					form.setFieldValue(
						"sku",
						detailProduct?.sku ?? productToEdit.sku ?? "",
						PREFILL,
					);

					setPreview(
						detailProduct?.image_url ?? productToEdit.image_url ?? null,
					);

					const options = detailProduct?.options || [];
					setVariants(
						options.map((opt) => ({
							id: opt.id,
							name: opt.name || "",
							additional_price: opt.additional_price || 0,
							isNew: false,
						})),
					);
				} else {
					form.reset();
					setPreview(null);
					setSelectedFile(null);
					setVariants([]);
				}
			}, 0);
		}
	}, [open, productToEdit, detailProduct]);

	const handleCropSuccess = (file: File) => {
		setSelectedFile(file);
		setPreview(URL.createObjectURL(file));
	};

	const handleAddVariant = () => {
		setVariants([...variants, { name: "", additional_price: 0, isNew: true }]);
	};

	const handleRemoveVariant = (index: number) => {
		if (variants[index].isNew) {
			setVariants(variants.filter((_, i) => i !== index));
		} else {
			toast.error(t("products.form.error_delete_variant"));
		}
	};

	const handleVariantChange = (
		index: number,
		field: keyof VariantItem,
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		value: any,
	) => {
		setVariants((prev) => {
			const newVariants = [...prev];
			newVariants[index] = { ...newVariants[index], [field]: value };
			return newVariants;
		});
	};

	const triggerMainImageUpload = () => {
		setTimeout(() => fileInputRef.current?.click(), 0);
	};

	const dirty =
		useStore(form.store, (s) => s.isDirty) ||
		!!selectedFile ||
		variants.some((v) => v.isNew);

	const isSubmitting =
		createMutation.isPending ||
		updateMutation.isPending ||
		uploadImageMutation.isPending ||
		createOptionMutation.isPending;

	return (
		<>
			<FormSheet
				open={open}
				onOpenChange={onOpenChange}
				dirty={dirty}
				title={
					productToEdit
						? t("products.form.title_edit")
						: t("products.form.title_create")
				}
				description={t("products.form.desc")}
				footer={
					<form.Subscribe
						selector={(state) => [state.canSubmit, state.isSubmitting]}
						children={([canSubmit, isSubmittingForm]) => (
							<Button
								type="submit"
								form="product-form"
								disabled={
									!canSubmit ||
									isSubmittingForm ||
									isSubmitting ||
									(!!productToEdit && isLoadingDetail)
								}
							>
								{isSubmitting || isSubmittingForm ? (
									<>
										<Loader2 className="mr-2 h-4 w-4 animate-spin" />{" "}
										{t("products.form.saving")}
									</>
								) : (
									t("products.form.save")
								)}
							</Button>
						)}
					/>
				}
			>
				{productToEdit && isLoadingDetail ? (
					<div className="flex h-full items-center justify-center">
						<Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
					</div>
				) : (
					<form
						id="product-form"
						onSubmit={(e) => {
							e.preventDefault();
							e.stopPropagation();
							form.handleSubmit();
						}}
						className="grid gap-6 py-4"
					>
						{/* Image Upload Section */}
						<div className="flex flex-col items-center gap-4">
							<Avatar
								className="h-24 w-24 border-2 border-muted cursor-pointer hover:opacity-80 transition-opacity"
								onClick={triggerMainImageUpload}
							>
								<AvatarImage
									src={preview || undefined}
									className="object-cover"
								/>
								<AvatarFallback className="bg-muted">
									<ImageIcon className="h-8 w-8 text-muted-foreground" />
								</AvatarFallback>
							</Avatar>
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={triggerMainImageUpload}
							>
								{preview
									? t("products.form.change_image")
									: t("products.form.upload_image")}
							</Button>

							{/* Input File Hidden terhubung ke hook */}
							<input
								ref={fileInputRef}
								type="file"
								accept="image/*"
								className="hidden"
								onChange={cropper.onFileChange}
							/>
						</div>

						<div className="grid gap-4">
							{/* Name */}
							<form.Field
								name="name"
								children={(field) => (
									<div className="grid gap-2">
										<Label htmlFor={field.name}>
											{t("products.form.name")}
										</Label>
										<div className="space-y-1">
											<Input
												id={field.name}
												name={field.name}
												value={field.state.value}
												onBlur={field.handleBlur}
												onChange={(e) => field.handleChange(e.target.value)}
											/>
											{field.state.meta.errors.length > 0 && (
												<p className="text-sm font-medium text-destructive">
													{formatError(field.state.meta.errors)}
												</p>
											)}
										</div>
									</div>
								)}
							/>

							{/* Category: the Worker stores a single `categoryId` */}
							<form.Field
								name="categoryIds"
								children={(field) => (
									<div className="grid gap-2">
										<Label>{t("products.form.category")}</Label>
										<div className="space-y-2">
											<RadioGroup
												value={String(field.state.value?.[0] ?? "")}
												onValueChange={(v) => field.handleChange([Number(v)])}
												className="grid grid-cols-2 gap-2 border rounded-sharp p-3 max-h-[150px] overflow-y-auto"
											>
												{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
												{categories.map((cat: any) => (
													<div
														key={cat.id}
														className="flex min-h-11 items-center space-x-2"
													>
														<RadioGroupItem
															id={`cat-${cat.id}`}
															value={String(cat.id)}
														/>
														<label
															htmlFor={`cat-${cat.id}`}
															className="flex min-h-11 flex-1 items-center text-sm font-medium leading-none cursor-pointer"
														>
															{cat.name}
														</label>
													</div>
												))}
											</RadioGroup>
											{field.state.meta.errors.length > 0 && (
												<p className="text-sm font-medium text-destructive">
													{formatError(field.state.meta.errors)}
												</p>
											)}
										</div>
									</div>
								)}
							/>

							{/* Price */}
							<form.Field
								name="price"
								children={(field) => (
									<div className="grid gap-2">
										<Label htmlFor={field.name}>
											{t("products.form.price")}
										</Label>
										<div className="space-y-1">
											<div className="relative">
												<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
													Rp
												</span>
												<Input
													id={field.name}
													name={field.name}
													type="text"
													inputMode="numeric"
													value={
														field.state.value
															? formatNumber(field.state.value)
															: ""
													}
													onBlur={field.handleBlur}
													onChange={(e) => {
														const val = e.target.value.replace(/\D/g, "");
														field.handleChange(Number(val));
													}}
													className="pl-9"
													placeholder="0"
												/>
											</div>
											{field.state.meta.errors.length > 0 && (
												<p className="text-sm font-medium text-destructive">
													{formatError(field.state.meta.errors)}
												</p>
											)}
										</div>
									</div>
								)}
							/>

							{/* Cost Price */}
							<form.Field
								name="costPrice"
								children={(field) => (
									<div className="grid gap-2">
										<Label htmlFor={field.name}>
											{t("products.form.cost_price")}
										</Label>
										<div className="space-y-1">
											<div className="relative">
												<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
													Rp
												</span>
												<Input
													id={field.name}
													name={field.name}
													type="text"
													inputMode="numeric"
													value={
														field.state.value
															? formatNumber(field.state.value)
															: ""
													}
													onBlur={field.handleBlur}
													onChange={(e) => {
														const val = e.target.value.replace(/\D/g, "");
														field.handleChange(Number(val));
													}}
													className="pl-9"
													placeholder="0"
												/>
											</div>
											{field.state.meta.errors.length > 0 && (
												<p className="text-sm font-medium text-destructive">
													{formatError(field.state.meta.errors)}
												</p>
											)}
										</div>
									</div>
								)}
							/>

							{/* Stock */}
							<form.Field
								name="stock"
								children={(field) => (
									<div className="grid gap-2">
										<Label htmlFor={field.name}>
											{t("products.form.stock")}
										</Label>
										<div className="space-y-1">
											<Input
												id={field.name}
												name={field.name}
												type="text"
												inputMode="numeric"
												value={
													field.state.value
														? formatNumber(field.state.value)
														: ""
												}
												onBlur={field.handleBlur}
												onChange={(e) => {
													const val = e.target.value.replace(/\D/g, "");
													field.handleChange(Number(val));
												}}
												placeholder="0"
											/>
											{field.state.meta.errors.length > 0 && (
												<p className="text-sm font-medium text-destructive">
													{formatError(field.state.meta.errors)}
												</p>
											)}
										</div>
									</div>
								)}
							/>
							{(["barcode", "sku"] as const).map((code) => (
								<form.Field
									key={code}
									name={code}
									children={(field) => (
										<div className="grid gap-2">
											<Label htmlFor={field.name}>
												{t(`products.form.${code}`)}
											</Label>
											<div className="space-y-1">
												<Input
													id={field.name}
													name={field.name}
													maxLength={64}
													value={field.state.value ?? ""}
													onBlur={field.handleBlur}
													onChange={(e) => {
														setCodeError({});
														field.handleChange(e.target.value);
													}}
													aria-invalid={!!codeError[code]}
												/>
												{(codeError[code] ||
													field.state.meta.errors.length > 0) && (
													<p className="text-sm font-medium text-destructive">
														{codeError[code] ??
															formatError(field.state.meta.errors)}
													</p>
												)}
											</div>
										</div>
									)}
								/>
							))}
						</div>

						{/* Variants Section */}
						<div className="space-y-4">
							<div className="flex items-center justify-between">
								<Label>{t("products.form.variants")}</Label>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={handleAddVariant}
								>
									<Plus className="mr-2 h-3 w-3" />{" "}
									{t("products.form.add_variant")}
								</Button>
							</div>

							<div className="space-y-3">
								{variants.map((variant, index) => (
									<div
										key={index}
										className="space-y-3 rounded-sharp border border-hairline bg-panel/40 p-3"
									>
										<div className="flex items-center justify-between gap-2 border-b border-hairline pb-2">
											<span className="font-mono text-xs font-medium text-foreground">
												Varian #{index + 1}
											</span>
											<Button
												type="button"
												variant="ghost"
												size="icon"
												className="size-8 text-destructive"
												onClick={() => handleRemoveVariant(index)}
												disabled={!variant.isNew}
												title={
													!variant.isNew
														? t("products.form.error_delete_variant")
														: t("products.actions.delete")
												}
											>
												<Trash className="h-4 w-4" />
											</Button>
										</div>

										<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
											<div className="space-y-1 sm:col-span-2">
												<Label className="text-xs font-medium text-muted-foreground">
													{t("products.form.variant_name")}
												</Label>
												<Input
													placeholder={t("products.form.variant_name")}
													value={variant.name}
													disabled={!variant.isNew}
													onChange={(e) =>
														handleVariantChange(index, "name", e.target.value)
													}
													required
												/>
											</div>

											<div className="space-y-1">
												<Label className="text-xs font-medium text-muted-foreground">
													{t("products.form.additional_price")}
												</Label>
												<div className="relative">
													<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
														Rp
													</span>
													<Input
														type="text"
														inputMode="numeric"
														placeholder={t("products.form.additional_price")}
														className="pl-9 font-mono tabular-nums"
														disabled={!variant.isNew}
														value={
															variant.additional_price
																? formatNumber(variant.additional_price)
																: ""
														}
														onChange={(e) => {
															const val = e.target.value.replace(/\D/g, "");
															handleVariantChange(
																index,
																"additional_price",
																Number(val),
															);
														}}
													/>
												</div>
											</div>

											<div className="space-y-1">
												<Label className="text-xs font-medium text-muted-foreground">
													{t("products.form.variant_stock", {
														defaultValue: "Stok varian",
													})}
												</Label>
												<Input
													type="number"
													inputMode="numeric"
													min={0}
													placeholder="Opsional"
													className="font-mono tabular-nums"
													value={variant.stock ?? ""}
													disabled={!variant.isNew}
													onChange={(e) =>
														handleVariantChange(
															index,
															"stock",
															e.target.value === ""
																? null
																: Number(e.target.value),
														)
													}
												/>
											</div>

											<div className="space-y-1 sm:col-span-2">
												<Label className="text-xs font-medium text-muted-foreground">
													{t("products.form.variant_group", {
														defaultValue: "Grup (mis. Ukuran)",
													})}
												</Label>
												<Input
													placeholder={t("products.form.variant_group", {
														defaultValue: "Grup (mis. Ukuran)",
													})}
													value={variant.group_name || ""}
													disabled={!variant.isNew}
													onChange={(e) =>
														handleVariantChange(
															index,
															"group_name",
															e.target.value,
														)
													}
												/>
											</div>
										</div>
									</div>
								))}
								{variants.some((v) => !v.isNew) && (
									<p className="text-xs text-muted-foreground">
										{t("products.form.variant_readonly")}
									</p>
								)}
								{variants.length === 0 && (
									<p className="text-sm text-center text-muted-foreground py-2">
										{t("products.form.no_variants")}
									</p>
								)}
							</div>
						</div>
					</form>
				)}
			</FormSheet>

			<ImageCropperDialog
				open={cropper.isDialogOpen}
				onOpenChange={cropper.setIsDialogOpen}
				imageSrc={cropper.imageSrc}
				crop={cropper.crop}
				zoom={cropper.zoom}
				setCrop={cropper.setCrop}
				setZoom={cropper.setZoom}
				onCropComplete={cropper.onCropComplete}
				onSave={() => cropper.onCropSave(handleCropSuccess)}
				aspectRatio={1}
			/>
		</>
	);
}
