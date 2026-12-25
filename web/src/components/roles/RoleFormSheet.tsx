import type { Permission } from "@pos-kasir/shared/permissions";
import { useForm, useStore } from "@tanstack/react-form";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { PREFILL } from "@/components/common/DiscardGuard";
import { FormSheet } from "@/components/common/FormSheet";
import { roleFormSchema } from "@/components/roles/formSchema";
import {
	OWN_ROLE_HINT_ID,
	PermissionMatrix,
} from "@/components/roles/PermissionMatrix";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import { useRoleMutation } from "@/lib/api/query/roles";

export type RoleRow = {
	id: string;
	name: string;
	permissions: Permission[];
	isSystem: boolean;
};

export function RoleFormSheet({
	open,
	onOpenChange,
	role,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	role: RoleRow | null;
}) {
	const { t } = useTranslation();
	const mutation = useRoleMutation();
	// The API answers 400 when an actor drops role.manage from their own role: lock it here.
	const ownRoleId = useAuth().user?.roleId;
	const own = !!role && !!ownRoleId && role.id === ownRoleId;
	const form = useForm({
		defaultValues: { name: "", permissions: [] as Permission[] },
		validators: { onChange: roleFormSchema },
		onSubmit: async ({ value }) => {
			const body = { name: value.name.trim(), permissions: value.permissions };
			await mutation
				.mutateAsync(
					role
						? { kind: "update", id: role.id, body }
						: { kind: "create", body },
				)
				.then(() => onOpenChange(false))
				.catch(() => {});
		},
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the sheet opens
	useEffect(() => {
		if (!open) return;
		form.reset();
		if (role) {
			form.setFieldValue("name", role.name, PREFILL);
			form.setFieldValue("permissions", role.permissions, PREFILL);
		}
	}, [open, role]);

	const dirty = useStore(form.store, (s) => s.isDirty);

	return (
		<FormSheet
			open={open}
			onOpenChange={onOpenChange}
			dirty={dirty}
			title={role ? t("roles.form.title_edit") : t("roles.form.title_create")}
			description={t("roles.form.description")}
			footer={
				<form.Subscribe
					selector={(s) => s.canSubmit}
					children={(canSubmit) => (
						<Button
							type="submit"
							form="role-form"
							disabled={!canSubmit || mutation.isPending}
						>
							{t("common.save")}
						</Button>
					)}
				/>
			}
		>
			<form
				id="role-form"
				className="grid gap-4"
				onSubmit={(e) => {
					e.preventDefault();
					e.stopPropagation();
					form.handleSubmit();
				}}
			>
				<form.Field
					name="name"
					children={(f) => (
						<div className="grid gap-2">
							<Label htmlFor="role-name">{t("roles.form.name")}</Label>
							<Input
								id="role-name"
								maxLength={64}
								value={f.state.value}
								onBlur={f.handleBlur}
								onChange={(e) => f.handleChange(e.target.value)}
							/>
						</div>
					)}
				/>
				<form.Field
					name="permissions"
					children={(f) => (
						<fieldset className="grid gap-3">
							<legend className="mb-2 text-sm font-medium">
								{t("roles.form.permissions")}
							</legend>
							<PermissionMatrix
								value={f.state.value}
								onChange={f.handleChange}
								pinned={own ? ["role.manage"] : []}
							/>
							{own && (
								<p
									id={OWN_ROLE_HINT_ID}
									className="text-xs text-muted-foreground"
								>
									{t("roles.form.own_role_hint")}
								</p>
							)}
						</fieldset>
					)}
				/>
			</form>
		</FormSheet>
	);
}
