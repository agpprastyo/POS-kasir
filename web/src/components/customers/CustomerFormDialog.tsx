import { useForm, useStore } from "@tanstack/react-form";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import * as z from "zod";
import { PREFILL } from "@/components/common/DiscardGuard";
import { FormSheet } from "@/components/common/FormSheet";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import type {
	InternalCustomersCreateCustomerRequest,
	InternalCustomersCustomerResponse,
	InternalCustomersUpdateCustomerRequest,
} from "@/lib/api/generated";
import {
	useCreateCustomerMutation,
	useUpdateCustomerMutation,
} from "@/lib/api/query/customers.ts";

export function CustomerFormDialog({
	open,
	onOpenChange,
	customerToEdit,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	customerToEdit: InternalCustomersCustomerResponse | null;
}) {
	const { t } = useTranslation();
	const createMutation = useCreateCustomerMutation();
	const updateMutation = useUpdateCustomerMutation();

	const form = useForm({
		defaultValues: {
			name: "",
			email: "",
			phone: "",
			address: "",
		},
		validators: {
			onChange: z.object({
				name: z.string().min(1, "Name is required"),
				email: z.string().email("Invalid email format").or(z.literal("")),
				phone: z.string(),
				address: z.string(),
			}),
		},
		onSubmit: async ({ value }) => {
			try {
				if (customerToEdit) {
					const payload: InternalCustomersUpdateCustomerRequest = {
						name: value.name,
						email: value.email || undefined,
						phone: value.phone || undefined,
						address: value.address || undefined,
					};

					await updateMutation.mutateAsync({
						id: customerToEdit.id!,
						body: payload,
					});
				} else {
					const payload: InternalCustomersCreateCustomerRequest = {
						name: value.name,
						email: value.email || undefined,
						phone: value.phone || undefined,
						address: value.address || undefined,
					};
					await createMutation.mutateAsync(payload);
				}
				onOpenChange(false);
				form.reset();
				// biome-ignore lint/suspicious/noExplicitAny: legacy any
			} catch (error: any) {
				console.error(error);
				const msg = error.response?.data?.error || "Unknown error";
				toast.error(t("customers.messages.save_failed", { message: msg }));
			}
		},
	});

	useEffect(() => {
		if (open) {
			if (customerToEdit) {
				form.reset();
				for (const k of ["name", "email", "phone", "address"] as const)
					form.setFieldValue(k, customerToEdit[k] || "", PREFILL);
			} else {
				form.reset();
			}
		}
	}, [open, customerToEdit]);

	const dirty = useStore(form.store, (s) => s.isDirty);

	return (
		<FormSheet
			open={open}
			onOpenChange={onOpenChange}
			dirty={dirty}
			title={
				customerToEdit
					? t("customers.form.title_edit", "Edit Customer")
					: t("customers.form.title_create", "Create Customer")
			}
			description={
				customerToEdit
					? t("customers.form.desc_edit", "Modify customer details")
					: t("customers.form.desc_create", "Add a new customer to the pos")
			}
			footer={
				<form.Subscribe
					selector={(state) => [state.canSubmit, state.isSubmitting]}
					children={([canSubmit, isSubmitting]) => (
						<Button
							type="submit"
							form="customer-form"
							disabled={
								!canSubmit ||
								isSubmitting ||
								createMutation.isPending ||
								updateMutation.isPending
							}
						>
							{(isSubmitting ||
								createMutation.isPending ||
								updateMutation.isPending) && (
								<Loader2 className="mr-2 h-4 w-4 animate-spin" />
							)}
							{customerToEdit
								? t("customers.form.save_changes", "Save changes")
								: t("customers.form.create_customer", "Add Customer")}
						</Button>
					)}
				/>
			}
		>
			<form
				id="customer-form"
				onSubmit={(e) => {
					e.preventDefault();
					e.stopPropagation();
					form.handleSubmit();
				}}
			>
				<div className="grid gap-4 py-4">
					{/* Name */}
					<form.Field
						name="name"
						children={(field) => (
							<div className="grid gap-2">
								<Label htmlFor={field.name}>
									{t("customers.form.name", "Name")} *
								</Label>
								<div className="flex flex-col gap-1">
									<Input
										id={field.name}
										name={field.name}
										value={field.state.value}
										onBlur={field.handleBlur}
										onChange={(e) => field.handleChange(e.target.value)}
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
							</div>
						)}
					/>
					{/* Email */}
					<form.Field
						name="email"
						children={(field) => (
							<div className="grid gap-2">
								<Label htmlFor={field.name}>
									{t("customers.form.email", "Email")}
								</Label>
								<div className="flex flex-col gap-1">
									<Input
										id={field.name}
										name={field.name}
										type="email"
										value={field.state.value}
										onBlur={field.handleBlur}
										onChange={(e) => field.handleChange(e.target.value)}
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
							</div>
						)}
					/>
					{/* Phone */}
					<form.Field
						name="phone"
						children={(field) => (
							<div className="grid gap-2">
								<Label htmlFor={field.name}>
									{t("customers.form.phone", "Phone")}
								</Label>
								<div className="flex flex-col gap-1">
									<Input
										id={field.name}
										name={field.name}
										value={field.state.value}
										onBlur={field.handleBlur}
										onChange={(e) => field.handleChange(e.target.value)}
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
							</div>
						)}
					/>
					{/* Address */}
					<form.Field
						name="address"
						children={(field) => (
							<div className="grid gap-2">
								<Label htmlFor={field.name}>
									{t("customers.form.address", "Address")}
								</Label>
								<div className="flex flex-col gap-1">
									<Input
										id={field.name}
										name={field.name}
										value={field.state.value}
										onBlur={field.handleBlur}
										onChange={(e) => field.handleChange(e.target.value)}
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
							</div>
						)}
					/>
				</div>
			</form>
		</FormSheet>
	);
}
