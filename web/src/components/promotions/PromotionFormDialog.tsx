import { useForm } from "@tanstack/react-form";
import type { TFunction } from "i18next";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { FormSheet } from "@/components/common/FormSheet";
import { Button } from "@/components/ui/button";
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
import {
	toPromotionPayload,
	toPromotionUpdatePayload,
} from "@/lib/api/adapters";
import { POSKasirInternalPromotionsRepositoryDiscountType } from "@/lib/api/generated";
import {
	type Promotion,
	useCreatePromotionMutation,
	useUpdatePromotionMutation,
} from "@/lib/api/query/promotions";

// Mirrors Worker `promoSchema` (`api/src/routes/promotions.ts`). Scope, dates, rules
// and targets are not in the API. `0` in a cap field means "no cap".
export const createPromotionSchema = (t: TFunction) =>
	z
		.object({
			name: z.string().trim().min(1, t("promotions.form.errors.name_required")),
			description: z.string().optional(),
			discount_type: z.nativeEnum(
				POSKasirInternalPromotionsRepositoryDiscountType,
			),
			discount_value: z
				.number(t("promotions.form.errors.discount_positive"))
				.int(t("promotions.form.errors.discount_positive"))
				.positive(t("promotions.form.errors.discount_positive")),
			max_discount_amount: z
				.number()
				.int(t("promotions.form.errors.max_discount_invalid"))
				.nonnegative(t("promotions.form.errors.max_discount_invalid")),
			min_order_amount: z
				.number()
				.int(t("promotions.form.errors.min_order_invalid"))
				.nonnegative(t("promotions.form.errors.min_order_invalid")),
			is_active: z.boolean(),
		})
		.refine(
			(v) =>
				v.discount_type !==
					POSKasirInternalPromotionsRepositoryDiscountType.DiscountTypePercentage ||
				v.discount_value <= 100,
			{
				path: ["discount_value"],
				message: t("promotions.form.errors.percentage_max"),
			},
		);

type PromotionFormValues = z.infer<ReturnType<typeof createPromotionSchema>>;

const EMPTY: PromotionFormValues = {
	name: "",
	description: "",
	discount_type:
		POSKasirInternalPromotionsRepositoryDiscountType.DiscountTypePercentage,
	discount_value: 0,
	max_discount_amount: 0,
	min_order_amount: 0,
	is_active: true,
};

const fromPromotion = (p: Promotion): PromotionFormValues => ({
	name: p.name,
	description: p.description ?? "",
	discount_type: p.discount_type,
	discount_value: p.discount_value,
	max_discount_amount: p.max_discount_amount ?? 0,
	min_order_amount: p.min_order_amount,
	is_active: p.is_active,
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

export function PromotionFormDialog({
	open,
	onOpenChange,
	promotion,
}: PromotionFormDialogProps) {
	const { t } = useTranslation();
	const createMutation = useCreatePromotionMutation();
	const updateMutation = useUpdatePromotionMutation();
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

	return (
		<FormSheet
			open={open}
			onOpenChange={onOpenChange}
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
						name="discount_type"
						children={(field) => (
							<div className="space-y-2">
								<Label htmlFor={field.name}>
									{t("promotions.form.discount_type")}
								</Label>
								<Select
									onValueChange={(val) =>
										field.handleChange(
											val as POSKasirInternalPromotionsRepositoryDiscountType,
										)
									}
									value={field.state.value}
								>
									<SelectTrigger id={field.name}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem
											value={
												POSKasirInternalPromotionsRepositoryDiscountType.DiscountTypePercentage
											}
										>
											{t("promotions.types.percentage")}
										</SelectItem>
										<SelectItem
											value={
												POSKasirInternalPromotionsRepositoryDiscountType.DiscountTypeFixedAmount
											}
										>
											{t("promotions.types.fixed_amount")}
										</SelectItem>
									</SelectContent>
								</Select>
								<FieldErrors errors={field.state.meta.errors} />
							</div>
						)}
					/>
					<form.Field
						name="discount_value"
						children={(field) => (
							<div className="space-y-2">
								<Label htmlFor={field.name}>
									{t("promotions.form.discount_value")}
								</Label>
								<Input
									id={field.name}
									name={field.name}
									type="number"
									min={0}
									value={field.state.value}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(Number(e.target.value))}
								/>
								<FieldErrors errors={field.state.meta.errors} />
							</div>
						)}
					/>
				</div>

				<form.Subscribe
					selector={(state) => state.values.discount_type}
					children={(type) =>
						type ===
						POSKasirInternalPromotionsRepositoryDiscountType.DiscountTypePercentage ? (
							<form.Field
								name="max_discount_amount"
								children={(field) => (
									<div className="space-y-2">
										<Label htmlFor={field.name}>
											{t("promotions.form.max_discount")}
										</Label>
										<Input
											id={field.name}
											name={field.name}
											type="number"
											min={0}
											value={field.state.value}
											onBlur={field.handleBlur}
											onChange={(e) =>
												field.handleChange(Number(e.target.value))
											}
										/>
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
					name="min_order_amount"
					children={(field) => (
						<div className="space-y-2">
							<Label htmlFor={field.name}>
								{t("promotions.form.min_order")}
							</Label>
							<Input
								id={field.name}
								name={field.name}
								type="number"
								min={0}
								value={field.state.value}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(Number(e.target.value))}
							/>
							<FieldErrors errors={field.state.meta.errors} />
						</div>
					)}
				/>

				<form.Field
					name="is_active"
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
