import { MoreHorizontal } from "lucide-react";
import type * as React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type RowAction = {
	key: string;
	label: string;
	icon: React.ComponentType<{ className?: string }>;
	onSelect: () => void;
	destructive?: boolean;
};

/**
 * Adaptive row actions. Needs an ancestor with the `@container` class (the table wrapper):
 * >= @2xl icon + label buttons, >= @sm icon-only buttons, narrower the `...` menu.
 */
export function RowActions({
	actions,
	menuLabel,
}: {
	actions: RowAction[];
	menuLabel: string;
}) {
	const { t } = useTranslation();
	if (actions.length === 0) return null;
	return (
		<>
			<div
				data-slot="row-actions-inline"
				className="hidden items-center justify-end gap-1 @sm:flex"
			>
				{actions.map(({ key, label, icon: Icon, onSelect, destructive }) => (
					<Button
						key={key}
						variant="ghost"
						aria-label={label}
						title={label}
						onClick={onSelect}
						className={cn(
							"size-11 p-0 @2xl:w-auto @2xl:px-3",
							destructive && "text-destructive hover:text-destructive",
						)}
					>
						<Icon className="size-4" />
						<span className="hidden @2xl:inline">{label}</span>
					</Button>
				))}
			</div>
			<div data-slot="row-actions-menu" className="@sm:hidden">
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button variant="ghost" className="size-11 p-0">
							<span className="sr-only">{t("common.open_menu")}</span>
							<MoreHorizontal className="size-4" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuLabel>{menuLabel}</DropdownMenuLabel>
						{actions.map(
							({ key, label, icon: Icon, onSelect, destructive }) => (
								<DropdownMenuItem
									key={key}
									onSelect={(e) => {
										if (destructive) e.preventDefault();
										onSelect();
									}}
									className={cn(
										"cursor-pointer",
										destructive && "text-destructive focus:text-destructive",
									)}
								>
									<Icon className="mr-2 size-4" /> {label}
								</DropdownMenuItem>
							),
						)}
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</>
	);
}
