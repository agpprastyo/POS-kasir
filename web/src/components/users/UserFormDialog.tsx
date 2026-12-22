// --- FORM DIALOG (CREATE / EDIT) ---

import type { UserCreate, UserUpdate } from "@pos-kasir/shared";
import { useForm, useStore } from "@tanstack/react-form";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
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
import { userFormSchema } from "@/components/users/formSchema";
import { useRoleOptions } from "@/lib/api/query/role-options";
import {
	type User,
	useCreateUserMutation,
	useUpdateUserMutation,
} from "@/lib/api/query/user.ts";
import { toast } from "@/lib/toast";

const errText = (err: unknown) =>
	typeof err === "object" && err && "message" in err
		? String(err.message)
		: typeof err === "object"
			? JSON.stringify(err)
			: String(err);

export function UserFormDialog({
	open,
	onOpenChange,
	userToEdit,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	userToEdit: User | null;
}) {
	const { t } = useTranslation();
	const createMutation = useCreateUserMutation();
	const updateMutation = useUpdateUserMutation();
	const roleOptions = useRoleOptions();
	// A role missing from the options (super_admin, or a custom role this user may not list)
	// stays as is: never silently re-assigned.
	const unknownRole =
		userToEdit !== null && !roleOptions.some((r) => r.id === userToEdit.roleId);

	const form = useForm({
		defaultValues: {
			username: "",
			email: "",
			password: "",
			roleId: "role-cashier",
		},
		validators: {
			onChange: userFormSchema(
				{
					username: t("users.form.error_username_required"),
					email: t("users.form.error_email_invalid"),
					password: t("users.form.error_password_min"),
				},
				!!userToEdit,
			),
		},
		onSubmit: async ({ value }) => {
			try {
				if (userToEdit) {
					const payload: UserUpdate = {
						name: value.username,
						email: value.email,
						roleId: unknownRole ? userToEdit.roleId : value.roleId,
					};

					await updateMutation.mutateAsync({
						id: userToEdit.id!,
						body: payload,
					});
					toast.success(t("users.form.success_update"));
				} else {
					const payload: UserCreate = {
						name: value.username,
						email: value.email,
						password: value.password,
						roleId: value.roleId,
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
					"roleId",
					userToEdit.roleId ?? "role-cashier",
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
											{field.state.meta.errors.map(errText).join(", ")}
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
											{field.state.meta.errors.map(errText).join(", ")}
										</em>
									)}
								</div>
							</div>
						)}
					/>
					{/* Role */}
					<form.Field
						name="roleId"
						children={(field) => (
							<div className="grid gap-2">
								<Label htmlFor={field.name}>{t("users.form.role")}</Label>
								<div className="flex flex-col gap-1">
									{unknownRole ? (
										<Input
											id={field.name}
											value={userToEdit?.role ?? ""}
											disabled
										/>
									) : (
										<Select
											value={field.state.value}
											onValueChange={(val) => field.handleChange(val)}
										>
											<SelectTrigger>
												<SelectValue
													placeholder={t("users.form.select_role")}
												/>
											</SelectTrigger>
											<SelectContent>
												{roleOptions.map((r) => (
													<SelectItem key={r.id} value={r.id}>
														{t(`users.roles.${r.name}`, {
															defaultValue: r.name,
															skipInterpolation: true,
														})}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									)}
									{field.state.meta.errors.length > 0 && (
										<em
											role="alert"
											className="text-sm font-medium text-destructive"
										>
											{field.state.meta.errors.map(errText).join(", ")}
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
												{field.state.meta.errors.map(errText).join(", ")}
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
