import { useForm } from "@tanstack/react-form";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import * as z from "zod";
import type { InternalCategoriesCreateCategoryRequest } from "@/lib/api/generated";
import {
	type Category,
	useCreateCategoryMutation,
	useUpdateCategoryMutation,
} from "@/lib/api/query/categories";
import { FormSheet } from "../common/FormSheet";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";

export function CategoryFormDialog({
	open,
	onOpenChange,
	categoryToEdit,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	categoryToEdit: Category | null;
}) {
	const { t } = useTranslation();
	const createMutation = useCreateCategoryMutation();
	const updateMutation = useUpdateCategoryMutation();

	const form = useForm({
		defaultValues: {
			name: "",
			description: "",
		},
		validators: {
			onChange: z.object({
				name: z.string().min(1),
				description: z
					.string()
					.trim()
					.max(200, t("settings.category.form.description_too_long")),
			}),
		},
		onSubmit: async ({ value }) => {
			const payload: InternalCategoriesCreateCategoryRequest = {
				name: value.name,
				description: value.description.trim() || null,
			};

			try {
				if (categoryToEdit && categoryToEdit.id) {
					await updateMutation.mutateAsync({
						id: categoryToEdit.id,
						body: payload,
					});
				} else {
					await createMutation.mutateAsync(payload);
				}
				onOpenChange(false);
				form.reset();
			} catch (error) {
				console.error(error);
			}
		},
	});

	useEffect(() => {
		if (open) {
			if (categoryToEdit) {
				form.setFieldValue("name", categoryToEdit.name || "");
				form.setFieldValue("description", categoryToEdit.description ?? "");
			} else {
				form.reset();
			}
		}
	}, [open, categoryToEdit]);

	return (
		<FormSheet
			open={open}
			onOpenChange={onOpenChange}
			title={
				categoryToEdit
					? t("settings.category.form.title_edit")
					: t("settings.category.form.title_add")
			}
			description={
				categoryToEdit
					? t("settings.category.form.desc_edit")
					: t("settings.category.form.desc_add")
			}
			footer={
				<form.Subscribe
					selector={(state) => [state.canSubmit, state.isSubmitting]}
					children={([canSubmit, isSubmitting]) => (
						<Button
							type="submit"
							form="category-form"
							disabled={
								!canSubmit ||
								isSubmitting ||
								createMutation.isPending ||
								updateMutation.isPending
							}
						>
							{isSubmitting ||
							createMutation.isPending ||
							updateMutation.isPending ? (
								<>
									<Loader2 className="mr-2 h-4 w-4 animate-spin" />{" "}
									{t("settings.category.form.saving")}
								</>
							) : (
								t("settings.category.form.save")
							)}
						</Button>
					)}
				/>
			}
		>
			<form
				id="category-form"
				onSubmit={(e) => {
					e.preventDefault();
					e.stopPropagation();
					form.handleSubmit();
				}}
			>
				<form.Field
					name="name"
					children={(field) => (
						<div className="grid gap-2">
							<Label htmlFor={field.name}>
								{t("settings.category.form.name_label")}
							</Label>
							<Input
								id={field.name}
								name={field.name}
								value={field.state.value}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
								placeholder={t("settings.category.form.name_placeholder")}
							/>
							{field.state.meta.errors.length > 0 && (
								<em
									role="alert"
									className="text-sm font-medium text-destructive"
								>
									{field.state.meta.errors
										.map((err) =>
											typeof err === "object"
												? // biome-ignore lint/suspicious/noExplicitAny: legacy any
													((err as any).message ?? JSON.stringify(err))
												: String(err),
										)
										.join(", ")}
								</em>
							)}
						</div>
					)}
				/>
				<form.Field
					name="description"
					children={(field) => (
						<div className="mt-4 grid gap-2">
							<Label htmlFor={field.name}>
								{t("settings.category.form.description_label")}
							</Label>
							<Textarea
								id={field.name}
								name={field.name}
								value={field.state.value}
								onBlur={field.handleBlur}
								onChange={(e) => field.handleChange(e.target.value)}
								placeholder={t(
									"settings.category.form.description_placeholder",
								)}
								rows={3}
							/>
							<p className="text-sm text-muted-foreground">
								{t("settings.category.form.description_hint")}
							</p>
							{field.state.meta.errors.length > 0 && (
								<em
									role="alert"
									className="text-sm font-medium text-destructive"
								>
									{field.state.meta.errors
										.map((err) =>
											typeof err === "object"
												? // biome-ignore lint/suspicious/noExplicitAny: legacy any
													((err as any).message ?? JSON.stringify(err))
												: String(err),
										)
										.join(", ")}
								</em>
							)}
						</div>
					)}
				/>
			</form>
		</FormSheet>
	);
}
