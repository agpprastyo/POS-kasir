// --- FORM DIALOG (CREATE / EDIT) ---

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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select.tsx";
import {
	type InternalUserCreateUserRequest,
	type InternalUserProfileResponse,
	type InternalUserUpdateUserRequest,
	UsersGetRoleEnum,
} from "@/lib/api/generated";
import {
	useCreateUserMutation,
	useUpdateUserMutation,
} from "@/lib/api/query/user.ts";

export function UserFormDialog({
	open,
	onOpenChange,
	userToEdit,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	userToEdit: InternalUserProfileResponse | null;
}) {
	const { t } = useTranslation();
	const createMutation = useCreateUserMutation();
	const updateMutation = useUpdateUserMutation();

	const form = useForm({
		defaultValues: {
			username: "",
			email: "",
			password: "",
			role: UsersGetRoleEnum.Cashier as UsersGetRoleEnum,
		},
		validators: {
			onChange: z.object({
				username: z.string().min(1),
				email: z.string().email(),
				password: userToEdit ? z.string() : z.string().min(6),
				role: z.nativeEnum(UsersGetRoleEnum),
			}),
		},
		onSubmit: async ({ value }) => {
			try {
				if (userToEdit) {
					const payload: InternalUserUpdateUserRequest = {
						username: value.username,
						email: value.email,
						role: value.role,
					};

					await updateMutation.mutateAsync({
						id: userToEdit.id!,
						body: payload,
					});
					toast.success(t("users.form.success_update"));
				} else {
					const payload: InternalUserCreateUserRequest = {
						username: value.username,
						email: value.email,
						password: value.password,
						role: value.role,
						is_active: true,
					};
					await createMutation.mutateAsync(payload);
					toast.success(t("users.form.success_create"));
				}
				onOpenChange(false);
				form.reset();
			} catch (error) {
				console.error(error);
				toast.error(t("users.form.error_save"));
			}
		},
	});

	useEffect(() => {
		if (open) {
			if (userToEdit) {
				form.reset();
				form.setFieldValue("username", userToEdit.username || "", PREFILL);
				form.setFieldValue("email", userToEdit.email || "", PREFILL);
				form.setFieldValue(
					"role",
					(userToEdit.role as UsersGetRoleEnum) || UsersGetRoleEnum.Cashier,
					PREFILL,
				);
			} else {
				form.reset();
			}
		}
	}, [open, userToEdit]);

	const dirty = useStore(form.store, (s) => s.isDirty);

	return (
		<FormSheet
			open={open}
			onOpenChange={onOpenChange}
			dirty={dirty}
			title={
				userToEdit ? t("users.form.title_edit") : t("users.form.title_create")
			}
			description={
				userToEdit ? t("users.form.desc_edit") : t("users.form.desc_create")
			}
			footer={
				<form.Subscribe
					selector={(state) => [state.canSubmit, state.isSubmitting]}
					children={([canSubmit, isSubmitting]) => (
						<Button
							type="submit"
							form="user-form"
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
							{userToEdit
								? t("users.form.save_changes")
								: t("users.form.create_user")}
						</Button>
					)}
				/>
			}
		>
			<form
				id="user-form"
				onSubmit={(e) => {
					e.preventDefault();
					e.stopPropagation();
					form.handleSubmit();
				}}
			>
				<div className="grid gap-4 py-4">
					{/* Username */}
					<form.Field
						name="username"
						children={(field) => (
							<div className="grid gap-2">
								<Label htmlFor={field.name}>{t("users.form.username")}</Label>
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
								<Label htmlFor={field.name}>{t("users.form.email")}</Label>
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
					{/* Role */}
					<form.Field
						name="role"
						children={(field) => (
							<div className="grid gap-2">
								<Label htmlFor={field.name}>{t("users.form.role")}</Label>
								<div className="flex flex-col gap-1">
									<Select
										value={field.state.value}
										onValueChange={(val: UsersGetRoleEnum) =>
											field.handleChange(val)
										}
									>
										<SelectTrigger>
											<SelectValue placeholder={t("users.form.select_role")} />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value={UsersGetRoleEnum.Admin}>
												{t("users.roles.admin")}
											</SelectItem>
											<SelectItem value={UsersGetRoleEnum.Manager}>
												{t("users.roles.manager")}
											</SelectItem>
											<SelectItem value={UsersGetRoleEnum.Cashier}>
												{t("users.roles.cashier")}
											</SelectItem>
										</SelectContent>
									</Select>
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

					{/* Password */}
					{!userToEdit && (
						<form.Field
							name="password"
							children={(field) => (
								<div className="grid gap-2">
									<Label htmlFor={field.name}>{t("users.form.password")}</Label>
									<div className="flex flex-col gap-1">
										<Input
											id={field.name}
											name={field.name}
											type="password"
											placeholder={t("users.form.password_placeholder")}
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
					)}
				</div>
			</form>
		</FormSheet>
	);
}
