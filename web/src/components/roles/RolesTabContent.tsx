import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ListArea } from "@/components/ListArea";
import { RoleFormSheet, type RoleRow } from "@/components/roles/RoleFormSheet";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { roleLabel } from "@/lib/api/query/role-options";
import { rolesListQueryOptions, useRoleMutation } from "@/lib/api/query/roles";

interface RolesTabContentProps {
	createOpen?: boolean;
	onCreateOpenChange?: (open: boolean) => void;
}

export function RolesTabContent({
	createOpen,
	onCreateOpenChange,
}: RolesTabContentProps = {}) {
	const { t } = useTranslation();
	const query = useQuery(rolesListQueryOptions());
	const mutation = useRoleMutation();
	const [editing, setEditing] = useState<RoleRow | null>(null);
	const [internalFormOpen, setInternalFormOpen] = useState(false);
	const isControlled =
		createOpen !== undefined && onCreateOpenChange !== undefined;
	const formOpen = isControlled ? createOpen : internalFormOpen;
	const setFormOpen = isControlled ? onCreateOpenChange : setInternalFormOpen;
	const [deleting, setDeleting] = useState<RoleRow | null>(null);
	const openForm = (r: RoleRow | null) => {
		setEditing(r);
		setFormOpen(true);
	};

	return (
		<div className="flex flex-col gap-4">
			{!isControlled && (
				<div className="flex justify-end">
					<Button onClick={() => openForm(null)}>
						<Plus className="mr-2 h-4 w-4" /> {t("roles.add_button")}
					</Button>
				</div>
			)}
			<ListArea query={query}>
				<div className="overflow-x-auto rounded-sharp border bg-card">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{t("roles.table.name")}</TableHead>
								<TableHead>{t("roles.table.permissions")}</TableHead>
								<TableHead className="text-right">
									{t("roles.table.actions")}
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{(query.data ?? []).map((r) => (
								<TableRow key={r.id}>
									<TableCell className="whitespace-nowrap font-medium">
										{roleLabel(t, r.name)}
										{r.isSystem && (
											<Badge variant="outline" className="ml-2">
												{t("roles.system")}
											</Badge>
										)}
									</TableCell>
									<TableCell className="whitespace-nowrap text-muted-foreground">
										{r.name === "super_admin"
											? t("roles.all_permissions")
											: t("roles.permission_count", {
													count: r.permissions.length,
												})}
									</TableCell>
									<TableCell className="whitespace-nowrap text-right">
										{r.name !== "super_admin" && (
											<>
												<Button
													variant="ghost"
													className="size-11 p-0"
													aria-label={`${t("common.edit")} ${r.name}`}
													onClick={() => openForm(r)}
												>
													<Pencil className="h-4 w-4" />
												</Button>
												{!r.isSystem && (
													<Button
														variant="ghost"
														className="size-11 p-0 text-destructive"
														aria-label={`${t("common.delete")} ${r.name}`}
														onClick={() => setDeleting(r)}
													>
														<Trash2 className="h-4 w-4" />
													</Button>
												)}
											</>
										)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			</ListArea>

			<RoleFormSheet
				open={formOpen}
				onOpenChange={setFormOpen}
				role={editing}
			/>
			<AlertDialog
				open={!!deleting}
				onOpenChange={(o) => !o && setDeleting(null)}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t("roles.delete_title")}</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="font-semibold text-foreground">
								"{deleting?.name}"
							</span>
							. {t("roles.delete_warning")}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							disabled={mutation.isPending}
							onClick={() =>
								deleting && mutation.mutate({ kind: "delete", id: deleting.id })
							}
						>
							{t("common.delete")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
