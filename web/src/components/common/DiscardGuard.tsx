import * as React from "react";
import { useTranslation } from "react-i18next";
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

/** `setFieldValue` option for pre-filling an edit form: keeps the field pristine, so it is not dirty. */
export const PREFILL = { dontUpdateMeta: true };

/**
 * Shared "Discard changes?" guard for form drawers and dialogs. Spread `guard` on
 * the `SheetContent` / `DialogContent` and render `dialog` inside it: while `dirty`,
 * an outside click or Esc asks first, otherwise it closes at once. Buttons that call
 * `onOpenChange(false)` directly (Cancel, the X) skip the guard.
 */
export function useDiscardGuard(dirty: boolean, onDiscard: () => void) {
	const { t } = useTranslation();
	const [asking, setAsking] = React.useState(false);
	const intercept = (e: Event) => {
		if (!dirty) return;
		e.preventDefault();
		setAsking(true);
	};
	return {
		guard: { onPointerDownOutside: intercept, onEscapeKeyDown: intercept },
		dialog: (
			<AlertDialog open={asking} onOpenChange={setAsking}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t("common.discard_title")}</AlertDialogTitle>
						<AlertDialogDescription>
							{t("common.discard_description")}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t("common.keep_editing")}</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								setAsking(false);
								onDiscard();
							}}
						>
							{t("common.discard")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		),
	};
}
