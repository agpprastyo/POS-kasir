import { Loader2, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { RowActions } from "@/components/ui/row-actions";
import {
	type Category,
	useDeleteCategoryMutation,
	useUpdateCategoryMutation,
} from "@/lib/api/query/categories";
import { AlertDialogFooter, AlertDialogHeader } from "../ui/alert-dialog";

export function CategoryActions({
	category,
	onEdit,
}: {
	category: Category;
	onEdit: () => void;
}) {
	const { t } = useTranslation();
	const deleteMutation = useDeleteCategoryMutation();
	const updateMutation = useUpdateCategoryMutation();
	const [showDeleteDialog, setShowDeleteDialog] = useState(false);

	const canEdit = updateMutation.isAllowed;
	const canDelete = deleteMutation.isAllowed;

	if (!canEdit && !canDelete) return null;

	const handleDelete = (e: React.MouseEvent) => {
		e.preventDefault();
		if (category.id) {
			deleteMutation.mutate(category.id, {
				onSuccess: () => setShowDeleteDialog(false),
			});
		}
	};

	return (
		<>
			<RowActions
				menuLabel={t("settings.category.table.actions")}
				actions={[
					...(canEdit
						? [
								{
									key: "edit",
									label: t("settings.category.actions.edit"),
									icon: Pencil,
									onSelect: onEdit,
								},
							]
						: []),
					...(canDelete
						? [
								{
									key: "delete",
									label: t("settings.category.actions.delete"),
									icon: Trash2,
									onSelect: () => setShowDeleteDialog(true),
									destructive: true,
								},
							]
						: []),
				]}
			/>

			<AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{t("settings.category.actions.delete_title")}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{t("settings.category.actions.delete_confirm")}{" "}
							<span className="font-semibold text-foreground">
								"{category.name}"
							</span>
							?{t("settings.category.actions.delete_warning")}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={deleteMutation.isPending}>
							{t("settings.category.actions.cancel")}
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDelete}
							disabled={deleteMutation.isPending}
							className="bg-destructive hover:bg-destructive/90 focus:ring-destructive"
						>
							{deleteMutation.isPending ? (
								<>
									<Loader2 className="mr-2 h-4 w-4 animate-spin" />{" "}
									{t("settings.category.actions.deleting")}
								</>
							) : (
								t("settings.category.actions.delete_button")
							)}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
