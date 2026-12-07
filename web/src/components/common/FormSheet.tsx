import type * as React from "react";
import { useTranslation } from "react-i18next";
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
 * the body are raised to the 44px tap target.
 */
export function FormSheet({
	open,
	onOpenChange,
	title,
	description,
	footer,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: React.ReactNode;
	description: React.ReactNode;
	footer?: React.ReactNode;
	children: React.ReactNode;
}) {
	const { t } = useTranslation();
	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent
				side="right"
				className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
				onOpenAutoFocus={(e) => {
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
				<div className="min-h-0 flex-1 overflow-y-auto p-6 [&_[data-slot=button]]:min-h-11 [&_[data-slot=button]]:min-w-11 [&_[data-slot=input]]:h-11 [&_[data-slot=select-trigger]]:h-11 [&_[data-slot=tabs-trigger]]:min-h-11">
					{children}
				</div>
				{footer && (
					<SheetFooter className="mt-0 flex-row justify-end border-t [&_[data-slot=button]]:min-h-11 [&_[data-slot=button]]:min-w-11">
						<SheetClose asChild>
							<Button type="button" variant="outline">
								{t("common.cancel")}
							</Button>
						</SheetClose>
						{footer}
					</SheetFooter>
				)}
			</SheetContent>
		</Sheet>
	);
}
