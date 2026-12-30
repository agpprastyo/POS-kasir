import { type DiscountType, discountType } from "@lokakas/shared";
import { useForm, useStore } from "@tanstack/react-form";
import type { TFunction } from "i18next";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { FormSheet } from "@/components/common/FormSheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useCategoriesListQuery } from "@/lib/api/query/categories";
import { useProductsListQuery } from "@/lib/api/query/products";
import {
	type Promotion,
	useCreatePromotionMutation,
	useUpdatePromotionMutation,
} from "@/lib/api/query/promotions";
import {
	type PromotionForm,
	toPromotionPayload,
	toPromotionUpdatePayload,
} from "./payload";

// Mirrors Worker `promoSchema` (`api/src/routes/promotions.ts`). Scope, dates, rules
// and targets are not in the API. `0` in a cap field means "no cap".
export const createPromotionSchema = (t: TFunction) =>
	z
		.object({
			name: z.string().trim().min(1, t("promotions.form.errors.name_required")),
			description: z.string().optional(),
			discountType,
			discountValue: z
				.number(t("promotions.form.errors.discount_positive"))
				.int(t("promotions.form.errors.discount_positive"))
				.positive(t("promotions.form.errors.discount_positive")),
			maxDiscountAmount: z
				.number()
				.int(t("promotions.form.errors.max_discount_invalid"))
				.nonnegative(t("promotions.form.errors.max_discount_invalid")),
			minOrderAmount: z
				.number()
				.int(t("promotions.form.errors.min_order_invalid"))
				.nonnegative(t("promotions.form.errors.min_order_invalid")),
			startDate: z.string().optional(),
			endDate: z.string().optional(),
			startTime: z.string().optional(),
			endTime: z.string().optional(),
			daysOfWeek: z.string().optional(),
			usageLimit: z.number().int().nonnegative().optional(),
			targetProductIds: z.string().optional(),
			targetCategoryIds: z.string().optional(),
			buyProductId: z.string().optional(),
			buyQuantity: z.number().int().nonnegative().optional(),
			freeProductId: z.string().optional(),
			freeQuantity: z.number().int().nonnegative().optional(),
			isActive: z.boolean(),
		})
		.refine((v) => v.discountType !== "percentage" || v.discountValue <= 100, {
			path: ["discountValue"],
			message: t("promotions.form.errors.percentage_max"),
		});

type PromotionFormValues = PromotionForm &
	z.infer<ReturnType<typeof createPromotionSchema>>;

const EMPTY: PromotionFormValues = {
	name: "",
	description: "",
	discountType: "percentage",
	discountValue: 0,
	maxDiscountAmount: 0,
	minOrderAmount: 0,
	startDate: "",
	endDate: "",
	startTime: "",
	endTime: "",
	daysOfWeek: "",
	usageLimit: 0,
	targetProductIds: "",
	targetCategoryIds: "",
	buyProductId: "",
	buyQuantity: 0,
	freeProductId: "",
	freeQuantity: 0,
	isActive: true,
};

const fromPromotion = (p: Promotion): PromotionFormValues => ({
	name: p.name,
	description: p.description ?? "",
	discountType: p.discountType,
	discountValue: p.discountValue,
	maxDiscountAmount: p.maxDiscountAmount ?? 0,
	minOrderAmount: p.minOrderAmount,
	startDate: p.startDate ?? "",
	endDate: p.endDate ?? "",
	startTime: p.startTime ?? "",
	endTime: p.endTime ?? "",
	daysOfWeek: p.daysOfWeek ?? "",
	usageLimit: p.usageLimit ?? 0,
	targetProductIds: p.targetProductIds ?? "",
	targetCategoryIds: p.targetCategoryIds ?? "",
	buyProductId: p.buyProductId ?? "",
	buyQuantity: p.buyQuantity ?? 0,
	freeProductId: p.freeProductId ?? "",
	freeQuantity: p.freeQuantity ?? 0,
	isActive: p.isActive,
});

function FieldErrors({ errors }: { errors: unknown[] }) {
	if (errors.length === 0) return null;
	return (
		<p className="text-sm font-medium text-destructive">
			{errors
				.map((err) =>
					typeof err === "object" && err !== null
						? ((err as { message?: string }).message ?? JSON.stringify(err))
						: String(err),
				)
				.join(", ")}
		</p>
	);
}

interface PromotionFormDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Set to edit: the form is pre-filled and sends only the changed fields. */
	promotion?: Promotion | null;
}

function parseIdList(raw?: string | null): string[] {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.map(String) : [];
	} catch {
		return [];
	}
}

function toggleIdInList(raw: string | undefined, id: string): string {
	const current = new Set(parseIdList(raw));
	if (current.has(id)) {
		current.delete(id);
	} else {
		current.add(id);
	}
	return current.size > 0 ? JSON.stringify(Array.from(current)) : "";
}

export function PromotionFormDialog({
	open,
	onOpenChange,
	promotion,
}: PromotionFormDialogProps) {
	const { t } = useTranslation();
	const createMutation = useCreatePromotionMutation();
	const updateMutation = useUpdatePromotionMutation();
	const { data: productsData } = useProductsListQuery({ limit: 100 });
	const { data: categoriesData } = useCategoriesListQuery();
	const products = productsData?.products ?? [];
	const categories = categoriesData ?? [];
	const initial = promotion ? fromPromotion(promotion) : EMPTY;
	const isEdit = !!promotion;
	const mutation = isEdit ? updateMutation : createMutation;
	const schema = useMemo(() => createPromotionSchema(t), [t]);
	const form = useForm({
		defaultValues: initial,
		validators: { onChange: schema },
		onSubmit: async ({ value }) => {
			if (mutation.isPending) return;
			try {
				if (promotion) {
					const body = toPromotionUpdatePayload(value, initial);
					// nothing changed: the API rejects an empty body, so skip the request
					if (Object.keys(body).length > 0)
						await updateMutation.mutateAsync({ id: promotion.id, body });
				} else {
					await createMutation.mutateAsync(toPromotionPayload(value));
				}
				onOpenChange(false);
			} catch {
				// the mutation's onError already toasted the API message
			}
		},
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the drawer opens or switches promotion
	useEffect(() => {
		if (open) form.reset(initial);
	}, [open, promotion?.id]);

	const isLoading = mutation.isPending;
	const dirty = useStore(form.store, (s) => s.isDirty);

	return (
		<FormSheet
			open={open}
			onOpenChange={onOpenChange}
			dirty={dirty}
			title={t(
				isEdit ? "promotions.form.title_edit" : "promotions.form.title_create",
			)}
			description={t("promotions.form.desc")}
			footer={
				<form.Subscribe
					selector={(state) => [state.canSubmit, state.isSubmitting]}
					children={([canSubmit, isSubmitting]) => (
						<Button
							type="submit"
							form="promotion-form"
							disabled={!canSubmit || isSubmitting || isLoading}
						>
							{isLoading || isSubmitting
								? t("promotions.form.saving")
								: t("promotions.form.save")}
						</Button>
					)}
				/>
			}
		>
			<form
				id="promotion-form"
				onSubmit={(e) => {
					e.preventDefault();
					e.stopPropagation();
					form.handleSubmit();
				}}
				className="space-y-4"
			>
				<form.Field
					name="name"
					children={(field) => (
						<div className="space-y-2">
							<Label htmlFor={field.name}>{t("promotions.form.name")}</Label>
							<Input
								id={field.name}
								name={field.name}
								value={field.state.value}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
								placeholder={t("promotions.form.name_placeholder")}
							/>
							<FieldErrors errors={field.state.meta.errors} />
						</div>
					)}
				/>

				<form.Field
					name="description"
					children={(field) => (
						<div className="space-y-2">
							<Label htmlFor={field.name}>
								{t("promotions.form.description")}
							</Label>
							<Textarea
								id={field.name}
								name={field.name}
								value={field.state.value}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
							/>
							<FieldErrors errors={field.state.meta.errors} />
						</div>
					)}
				/>

				<div className="grid grid-cols-2 gap-4">
					<form.Field
						name="discountType"
						children={(field) => (
							<div className="space-y-2">
								<Label htmlFor={field.name}>
									{t("promotions.form.discount_type")}
								</Label>
								<Select
									onValueChange={(val) =>
										field.handleChange(val as DiscountType)
									}
									value={field.state.value}
								>
									<SelectTrigger id={field.name}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="percentage">
											{t("promotions.types.percentage")}
										</SelectItem>
										<SelectItem value="fixed">
											{t("promotions.types.fixed_amount")}
										</SelectItem>
									</SelectContent>
								</Select>
								<FieldErrors errors={field.state.meta.errors} />
							</div>
						)}
					/>
					<form.Subscribe
						selector={(state) => state.values.discountType}
						children={(type) => (
							<form.Field
								name="discountValue"
								children={(field) => (
									<div className="space-y-2">
										<Label htmlFor={field.name}>
											{t("promotions.form.discount_value")}
										</Label>
										<div className="relative">
											{type === "fixed" && (
												<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
													Rp
												</span>
											)}
											<Input
												id={field.name}
												name={field.name}
												type="number"
												inputMode="numeric"
												min={0}
												placeholder="0"
												value={field.state.value === 0 ? "" : field.state.value}
												onBlur={field.handleBlur}
												onChange={(e) =>
													field.handleChange(
														e.target.value === "" ? 0 : Number(e.target.value),
													)
												}
												className={`font-mono tabular-nums ${type === "fixed" ? "pl-9" : "pr-8"}`}
											/>
											{type === "percentage" && (
												<span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
													%
												</span>
											)}
										</div>
										<FieldErrors errors={field.state.meta.errors} />
									</div>
								)}
							/>
						)}
					/>
				</div>

				<form.Subscribe
					selector={(state) => state.values.discountType}
					children={(type) =>
						type === "percentage" ? (
							<form.Field
								name="maxDiscountAmount"
								children={(field) => (
									<div className="space-y-2">
										<Label htmlFor={field.name}>
											{t("promotions.form.max_discount")}
										</Label>
										<div className="relative">
											<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
												Rp
											</span>
											<Input
												id={field.name}
												name={field.name}
												type="number"
												inputMode="numeric"
												min={0}
												placeholder="0"
												value={field.state.value === 0 ? "" : field.state.value}
												onBlur={field.handleBlur}
												onChange={(e) =>
													field.handleChange(
														e.target.value === "" ? 0 : Number(e.target.value),
													)
												}
												className="pl-9 font-mono tabular-nums"
											/>
										</div>
										<p className="text-sm text-muted-foreground">
											{t("promotions.form.max_discount_hint")}
										</p>
										<FieldErrors errors={field.state.meta.errors} />
									</div>
								)}
							/>
						) : null
					}
				/>

				<form.Field
					name="minOrderAmount"
					children={(field) => (
						<div className="space-y-2">
							<Label htmlFor={field.name}>
								{t("promotions.form.min_order")}
							</Label>
							<div className="relative">
								<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
									Rp
								</span>
								<Input
									id={field.name}
									name={field.name}
									type="number"
									inputMode="numeric"
									min={0}
									placeholder="0"
									value={field.state.value === 0 ? "" : field.state.value}
									onBlur={field.handleBlur}
									onChange={(e) =>
										field.handleChange(
											e.target.value === "" ? 0 : Number(e.target.value),
										)
									}
									className="pl-9 font-mono tabular-nums"
								/>
							</div>
							<FieldErrors errors={field.state.meta.errors} />
						</div>
					)}
				/>

				<div className="grid grid-cols-2 gap-4">
					<form.Field
						name="startDate"
						children={(field) => (
							<div className="space-y-2">
								<Label htmlFor={field.name}>Mulai Tanggal</Label>
								<Input
									id={field.name}
									name={field.name}
									type="date"
									value={field.state.value ?? ""}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(e.target.value)}
								/>
							</div>
						)}
					/>
					<form.Field
						name="endDate"
						children={(field) => (
							<div className="space-y-2">
								<Label htmlFor={field.name}>Sampai Tanggal</Label>
								<Input
									id={field.name}
									name={field.name}
									type="date"
									value={field.state.value ?? ""}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(e.target.value)}
								/>
							</div>
						)}
					/>
				</div>

				<div className="grid grid-cols-2 gap-4">
					<form.Field
						name="startTime"
						children={(field) => (
							<div className="space-y-2">
								<Label htmlFor={field.name}>Jam Mulai</Label>
								<Input
									id={field.name}
									name={field.name}
									type="time"
									value={field.state.value ?? ""}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(e.target.value)}
								/>
							</div>
						)}
					/>
					<form.Field
						name="endTime"
						children={(field) => (
							<div className="space-y-2">
								<Label htmlFor={field.name}>Jam Selesai</Label>
								<Input
									id={field.name}
									name={field.name}
									type="time"
									value={field.state.value ?? ""}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(e.target.value)}
								/>
							</div>
						)}
					/>
				</div>

				<form.Field
					name="daysOfWeek"
					children={(field) => {
						const weekdays = [
							{ day: 1, label: "Sen" },
							{ day: 2, label: "Sel" },
							{ day: 3, label: "Rab" },
							{ day: 4, label: "Kam" },
							{ day: 5, label: "Jum" },
							{ day: 6, label: "Sab" },
							{ day: 0, label: "Min" },
						];
						const selected = new Set(parseIdList(field.state.value));
						return (
							<div className="space-y-2">
								<Label>Hari Aktif (Kosong = Setiap Hari)</Label>
								<div className="flex flex-wrap gap-2">
									{weekdays.map(({ day, label }) => {
										const key = String(day);
										const inputId = `promo-weekday-${key}`;
										return (
											<label
												key={key}
												htmlFor={inputId}
												className="flex min-h-9 cursor-pointer items-center gap-1.5 border border-hairline bg-card px-2.5 text-xs"
											>
												<Checkbox
													id={inputId}
													checked={selected.has(key)}
													onCheckedChange={() => {
														const next = new Set(selected);
														if (next.has(key)) next.delete(key);
														else next.add(key);
														field.handleChange(
															next.size > 0
																? JSON.stringify(
																		Array.from(next).map(Number).sort(),
																	)
																: "",
														);
													}}
												/>
												<span>{label}</span>
											</label>
										);
									})}
								</div>
							</div>
						);
					}}
				/>

				<form.Field
					name="usageLimit"
					children={(field) => (
						<div className="space-y-2">
							<Label htmlFor={field.name}>Batas Kuota Penggunaan</Label>
							<Input
								id={field.name}
								name={field.name}
								type="number"
								inputMode="numeric"
								min={0}
								placeholder="0"
								value={
									!field.state.value || field.state.value === 0
										? ""
										: field.state.value
								}
								onBlur={field.handleBlur}
								onChange={(e) =>
									field.handleChange(
										e.target.value === "" ? 0 : Number(e.target.value),
									)
								}
								className="font-mono tabular-nums"
							/>
						</div>
					)}
				/>

				<div className="space-y-3 border border-hairline bg-muted/20 p-3">
					<p className="text-xs font-medium text-foreground">
						Target Produk / Kategori (Opsional)
					</p>
					<form.Field
						name="targetProductIds"
						children={(field) => {
							const selected = new Set(parseIdList(field.state.value));
							return (
								<div className="space-y-1.5">
									<Label>Produk Target ({selected.size})</Label>
									<div className="max-h-36 space-y-1 overflow-y-auto border border-hairline bg-card p-2">
										{products.length === 0 ? (
											<p className="text-xs text-muted-foreground">
												Belum ada produk.
											</p>
										) : (
											products.map((product) => {
												const id = String(product.id);
												const inputId = `promo-target-product-${id}`;
												return (
													<label
														key={id}
														htmlFor={inputId}
														className="flex min-h-9 cursor-pointer items-center gap-2 px-1 text-sm"
													>
														<Checkbox
															id={inputId}
															checked={selected.has(id)}
															onCheckedChange={() =>
																field.handleChange(
																	toggleIdInList(field.state.value, id),
																)
															}
														/>
														<span className="truncate">{product.name}</span>
													</label>
												);
											})
										)}
									</div>
								</div>
							);
						}}
					/>
					<form.Field
						name="targetCategoryIds"
						children={(field) => {
							const selected = new Set(parseIdList(field.state.value));
							return (
								<div className="space-y-1.5">
									<Label>Kategori Target ({selected.size})</Label>
									<div className="max-h-36 space-y-1 overflow-y-auto border border-hairline bg-card p-2">
										{categories.length === 0 ? (
											<p className="text-xs text-muted-foreground">
												Belum ada kategori.
											</p>
										) : (
											categories.map((category) => {
												const id = String(category.id);
												const inputId = `promo-target-category-${id}`;
												return (
													<label
														key={id}
														htmlFor={inputId}
														className="flex min-h-9 cursor-pointer items-center gap-2 px-1 text-sm"
													>
														<Checkbox
															id={inputId}
															checked={selected.has(id)}
															onCheckedChange={() =>
																field.handleChange(
																	toggleIdInList(field.state.value, id),
																)
															}
														/>
														<span className="truncate">{category.name}</span>
													</label>
												);
											})
										)}
									</div>
								</div>
							);
						}}
					/>
				</div>

				<div className="space-y-3 border border-hairline bg-muted/20 p-3">
					<p className="text-xs font-medium text-foreground">
						Aturan BOGO / Beli X Gratis Y (Opsional)
					</p>
					<div className="grid grid-cols-2 gap-3">
						<form.Field
							name="buyProductId"
							children={(field) => (
								<div className="space-y-1.5">
									<Label htmlFor={field.name}>Produk Beli</Label>
									<Select
										value={field.state.value || "__none__"}
										onValueChange={(val) =>
											field.handleChange(val === "__none__" ? "" : val)
										}
									>
										<SelectTrigger id={field.name}>
											<SelectValue placeholder="Pilih produk" />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="__none__">—</SelectItem>
											{products.map((product) => (
												<SelectItem key={product.id} value={String(product.id)}>
													{product.name}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							)}
						/>
						<form.Field
							name="buyQuantity"
							children={(field) => (
								<div className="space-y-1.5">
									<Label htmlFor={field.name}>Qty Beli</Label>
									<Input
										id={field.name}
										name={field.name}
										type="number"
										inputMode="numeric"
										min={0}
										placeholder="0"
										value={
											!field.state.value || field.state.value === 0
												? ""
												: field.state.value
										}
										onBlur={field.handleBlur}
										onChange={(e) =>
											field.handleChange(
												e.target.value === "" ? 0 : Number(e.target.value),
											)
										}
										className="font-mono tabular-nums"
									/>
								</div>
							)}
						/>
					</div>
					<div className="grid grid-cols-2 gap-3">
						<form.Field
							name="freeProductId"
							children={(field) => (
								<div className="space-y-1.5">
									<Label htmlFor={field.name}>Produk Gratis</Label>
									<Select
										value={field.state.value || "__none__"}
										onValueChange={(val) =>
											field.handleChange(val === "__none__" ? "" : val)
										}
									>
										<SelectTrigger id={field.name}>
											<SelectValue placeholder="Pilih produk" />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="__none__">—</SelectItem>
											{products.map((product) => (
												<SelectItem key={product.id} value={String(product.id)}>
													{product.name}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							)}
						/>
						<form.Field
							name="freeQuantity"
							children={(field) => (
								<div className="space-y-1.5">
									<Label htmlFor={field.name}>Qty Gratis</Label>
									<Input
										id={field.name}
										name={field.name}
										type="number"
										inputMode="numeric"
										min={0}
										placeholder="0"
										value={
											!field.state.value || field.state.value === 0
												? ""
												: field.state.value
										}
										onBlur={field.handleBlur}
										onChange={(e) =>
											field.handleChange(
												e.target.value === "" ? 0 : Number(e.target.value),
											)
										}
										className="font-mono tabular-nums"
									/>
								</div>
							)}
						/>
					</div>
				</div>

				<form.Field
					name="isActive"
					children={(field) => (
						<div className="flex flex-row items-center justify-between rounded-sharp border p-4">
							<div className="space-y-0.5">
								<Label htmlFor={field.name} className="text-sm">
									{t("promotions.form.is_active")}
								</Label>
							</div>
							<Switch
								id={field.name}
								checked={field.state.value}
								onCheckedChange={field.handleChange}
							/>
						</div>
					)}
				/>
			</form>
		</FormSheet>
	);
}
