import { useForm } from "@tanstack/react-form";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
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
import { toPromotionPayload } from "@/lib/api/adapters";
import { POSKasirInternalPromotionsRepositoryDiscountType } from "@/lib/api/generated";
import { useCreatePromotionMutation } from "@/lib/api/query/promotions";

// Mirrors Worker `promoSchema` (`api/src/routes/promotions.ts`). Scope, dates, rules
// and targets are not in the API, and it has no update route: create only.
const promotionSchema = z.object({
	name: z.string().min(1, "Name is required"),
	description: z.string().optional(),
	discount_type: z.nativeEnum(POSKasirInternalPromotionsRepositoryDiscountType),
	discount_value: z.coerce.number().int().positive(),
	is_active: z.boolean().default(true),
});

interface PromotionFormDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function PromotionFormDialog({
	open,
	onOpenChange,
}: PromotionFormDialogProps) {
	const { t } = useTranslation();
	const createMutation = useCreatePromotionMutation();
	const form = useForm({
		defaultValues: {
			name: "",
			description: "",
			discount_type:
				POSKasirInternalPromotionsRepositoryDiscountType.DiscountTypePercentage as POSKasirInternalPromotionsRepositoryDiscountType,
			discount_value: 0,
			is_active: true,
		},
		validators: {
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			onChange: promotionSchema as any,
		},
		onSubmit: async ({ value }) => {
			createMutation.mutate(toPromotionPayload(value), {
				onSuccess: () => onOpenChange(false),
			});
		},
	});

	useEffect(() => {
		if (open) form.reset();
	}, [open, form]);

	const isLoading = createMutation.isPending;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>{t("promotions.form.title_create")}</DialogTitle>
					<DialogDescription>{t("promotions.form.desc")}</DialogDescription>
				</DialogHeader>

				<form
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
								{field.state.meta.errors.length > 0 && (
									<p className="text-sm font-medium text-destructive">
										{field.state.meta.errors
											.map((err) =>
												typeof err === "object"
													? // biome-ignore lint/suspicious/noExplicitAny: legacy any
														((err as any).message ?? JSON.stringify(err))
													: String(err),
											)
											.join(", ")}
									</p>
								)}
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
								{field.state.meta.errors.length > 0 && (
									<p className="text-sm font-medium text-destructive">
										{field.state.meta.errors
											.map((err) =>
												typeof err === "object"
													? // biome-ignore lint/suspicious/noExplicitAny: legacy any
														((err as any).message ?? JSON.stringify(err))
													: String(err),
											)
											.join(", ")}
									</p>
								)}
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
									{field.state.meta.errors.length > 0 && (
										<p className="text-sm font-medium text-destructive">
											{field.state.meta.errors
												.map((err) =>
													typeof err === "object"
														? // biome-ignore lint/suspicious/noExplicitAny: legacy any
															((err as any).message ?? JSON.stringify(err))
														: String(err),
												)
												.join(", ")}
										</p>
									)}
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
										value={field.state.value}
										onBlur={field.handleBlur}
										onChange={(e) => field.handleChange(Number(e.target.value))}
									/>
									{field.state.meta.errors.length > 0 && (
										<p className="text-sm font-medium text-destructive">
											{field.state.meta.errors
												.map((err) =>
													typeof err === "object"
														? // biome-ignore lint/suspicious/noExplicitAny: legacy any
															((err as any).message ?? JSON.stringify(err))
														: String(err),
												)
												.join(", ")}
										</p>
									)}
								</div>
							)}
						/>
					</div>

					<form.Field
						name="is_active"
						children={(field) => (
							<div className="flex flex-row items-center justify-between rounded-lg border p-4">
								<div className="space-y-0.5">
									<Label className="text-sm">
										{t("promotions.form.is_active")}
									</Label>
								</div>
								<Switch
									checked={field.state.value}
									onCheckedChange={field.handleChange}
								/>
							</div>
						)}
					/>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
						>
							{t("common.cancel")}
						</Button>
						<form.Subscribe
							selector={(state) => [state.canSubmit, state.isSubmitting]}
							children={([canSubmit, isSubmitting]) => (
								<Button
									type="submit"
									disabled={!canSubmit || isSubmitting || isLoading}
								>
									{isLoading || isSubmitting
										? t("promotions.form.saving")
										: t("promotions.form.save")}
								</Button>
							)}
						/>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
