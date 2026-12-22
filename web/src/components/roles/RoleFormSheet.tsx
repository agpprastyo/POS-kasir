import { type Permission, permissions } from "@pos-kasir/shared";
import { useForm, useStore } from "@tanstack/react-form";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { PREFILL } from "@/components/common/DiscardGuard";
import { FormSheet } from "@/components/common/FormSheet";
import { roleFormSchema } from "@/components/roles/formSchema";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
							{permissions.map((p) => {
								const on = f.state.value.includes(p);
								return (
									<div key={p} className="flex items-center gap-3">
										<Checkbox
											id={`perm-${p}`}
											checked={on}
											onCheckedChange={(c) =>
												f.handleChange(
													c === true
														? [...f.state.value, p]
														: f.state.value.filter((x) => x !== p),
												)
											}
										/>
										<Label htmlFor={`perm-${p}`} className="font-normal">
											{t(`roles.permissions.${p}`)}
										</Label>
									</div>
								);
							})}
						</fieldset>
					)}
				/>
			</form>
		</FormSheet>
	);
}
