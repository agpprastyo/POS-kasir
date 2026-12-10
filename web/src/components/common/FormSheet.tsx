import * as React from "react";
import { useTranslation } from "react-i18next";
import { useDiscardGuard } from "@/components/common/DiscardGuard";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@/components/ui/sheet";

// First field to focus on open: Radix would otherwise pick the first tab or button.
const FIRST_FIELD =
	"input:not([type=hidden]):not([type=file]):not(:disabled), textarea:not(:disabled), [role=combobox]:not(:disabled)";

/**
 * Right-side drawer shared by every add/edit form: fixed header, scrolling body,
 * sticky footer (Cancel + `footer`, usually the submit button). Controls inside
 * the body are raised to the 44px tap target. While `dirty`, an outside click or
 * Esc asks "Discard changes?" first; Cancel and the X close at once.
 */
export function FormSheet({
	open,
	onOpenChange,
	title,
	description,
	footer,
	dirty = false,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: React.ReactNode;
	description: React.ReactNode;
	footer?: React.ReactNode;
	dirty?: boolean;
	children: React.ReactNode;
}) {
	const { t } = useTranslation();
	// These sheets are opened by state, not by a SheetTrigger, so Radix has no trigger
	// to give focus back to on close. Remember the opener ourselves.
	const opener = React.useRef<HTMLElement | null>(null);
	const { guard, dialog } = useDiscardGuard(dirty, () => onOpenChange(false));
	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent
				side="right"
				{...guard}
				className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
				onCloseAutoFocus={(e) => {
					if (opener.current?.isConnected) {
						e.preventDefault();
						opener.current.focus();
					}
				}}
				onOpenAutoFocus={(e) => {
					opener.current = document.activeElement as HTMLElement | null;
					const first =
						e.currentTarget instanceof HTMLElement
							? e.currentTarget.querySelector<HTMLElement>(FIRST_FIELD)
							: null;
					if (first) {
						e.preventDefault();
						first.focus();
					}
				}}
			>
				<SheetHeader className="border-b pr-16">
					<SheetTitle>{title}</SheetTitle>
					<SheetDescription>{description}</SheetDescription>
				</SheetHeader>
				<div className="min-h-0 flex-1 overflow-y-auto p-6 [&_button:not([role=radio])]:min-h-11 [&_button:not([role=radio])]:min-w-11 [&_[data-slot=input]]:h-11 [&_[data-slot=select-trigger]]:h-11 [&_[data-slot=tabs-trigger]]:min-h-11">
					{children}
				</div>
				{footer && (
					<SheetFooter className="mt-0 flex-row justify-end border-t [&_button]:min-h-11 [&_button]:min-w-11">
						<SheetClose asChild>
							<Button type="button" variant="outline">
								{t("common.cancel")}
							</Button>
						</SheetClose>
						{footer}
					</SheetFooter>
				)}
				{dialog}
			</SheetContent>
		</Sheet>
	);
}
