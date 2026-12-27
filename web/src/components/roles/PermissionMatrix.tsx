import {
	normalizePermissions,
	type Permission,
} from "@lokakas/shared/permissions";
import { useTranslation } from "react-i18next";
import {
	cellOf,
	MATRIX_ACTIONS,
	MATRIX_RESOURCES,
	SINGLE_PERMISSIONS,
} from "@/components/roles/matrix";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

/**
 * Permission picker: resource x action grid plus single checkboxes. Ticking create/update/delete ticks and
 * locks read of the same resource, via the shared closure (the API normalizes again; this is convenience).
 * `pinned` permissions stay ticked and locked. A locked box names its reason via `aria-describedby`
 * (`OWN_ROLE_HINT_ID` = the hint the role form renders for a pinned box).
 */
export const OWN_ROLE_HINT_ID = "own-role-hint";
const IMPLIED_HINT_ID = "perm-implied-hint";

export function PermissionMatrix({
	value,
	onChange,
	pinned = [],
}: {
	value: Permission[];
	onChange: (next: Permission[]) => void;
	pinned?: readonly Permission[];
}) {
	const { t } = useTranslation();
	const box = (p: Permission, id?: string) => {
		const implied = normalizePermissions(value.filter((x) => x !== p)).includes(
			p,
		);
		const locked = implied || pinned.includes(p);
		return (
			<Checkbox
				id={id}
				aria-label={id ? undefined : t(`roles.permissions.${p}`)}
				checked={locked || value.includes(p)}
				disabled={locked}
				aria-describedby={
					pinned.includes(p)
						? OWN_ROLE_HINT_ID
						: implied
							? IMPLIED_HINT_ID
							: undefined
				}
				onCheckedChange={(c) =>
					onChange(
						c === true
							? normalizePermissions([...value, p])
							: value.filter((x) => x !== p),
					)
				}
			/>
		);
	};
	return (
		<div className="grid gap-4">
			<p id={IMPLIED_HINT_ID} className="sr-only">
				{t("roles.form.implied_hint")}
			</p>
			<table className="w-full text-sm">
				<thead>
					<tr className="text-left text-muted-foreground">
						<th className="font-normal" />
						{MATRIX_ACTIONS.map((a) => (
							<th key={a} className="px-1 text-center font-normal">
								{t(`roles.actions.${a}`)}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{MATRIX_RESOURCES.map((r) => (
						<tr key={r} className="h-11">
							<th scope="row" className="py-2 text-left font-medium">
								{t(`roles.resources.${r}`)}
							</th>
							{MATRIX_ACTIONS.map((a) => (
								<td key={a} className="px-1 text-center">
									<div className="flex h-11 items-center justify-center">
										{box(cellOf(r, a))}
									</div>
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
			<div className="grid">
				{SINGLE_PERMISSIONS.map((p) => (
					<div key={p} className="flex min-h-11 items-center gap-3">
						{box(p, `perm-${p}`)}
						<Label htmlFor={`perm-${p}`} className="font-normal">
							{t(`roles.permissions.${p}`)}
						</Label>
					</div>
				))}
			</div>
		</div>
	);
}
