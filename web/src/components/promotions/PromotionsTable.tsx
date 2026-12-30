import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { Promotion } from "@/lib/api/query/promotions";
import { formatRupiah } from "@/lib/utils";

interface PromotionsTableProps {
	promotions: Promotion[];
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	onDelete: (id: string) => void;
	onEdit: (promotion: Promotion) => void;
	onToggleActive: (promotion: Promotion, isActive: boolean) => void;
	/** an update is in flight: every switch is disabled */
	togglePending?: boolean;
	canEdit?: boolean;
	canDelete?: boolean;
}

export function PromotionsTable({
	promotions,
	t,
	onDelete,
	onEdit,
	onToggleActive,
	togglePending,
	canEdit,
	canDelete,
}: PromotionsTableProps) {
	const hasAnyAction = canEdit || canDelete;

	const renderDiscount = (promo: Promotion) => (
		<div className="flex flex-col">
			<span className="font-mono font-medium tabular-nums text-foreground">
				{promo.discountType === "percentage"
					? `${promo.discountValue}%`
					: formatRupiah(promo.discountValue)}
			</span>
			{promo.maxDiscountAmount && promo.maxDiscountAmount > 0 && (
				<span className="font-mono text-xs text-muted-foreground tabular-nums">
					{t("promotions.table.max")} {formatRupiah(promo.maxDiscountAmount)}
				</span>
			)}
		</div>
	);

	const renderActionsMenu = (promo: Promotion) => (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="ghost" className="size-11 p-0">
					<span className="sr-only">{t("promotions.actions.open_menu")}</span>
					<MoreHorizontal className="h-4 w-4" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuLabel>{t("common.actions")}</DropdownMenuLabel>
				{canEdit && (
					<DropdownMenuItem onClick={() => onEdit(promo)}>
						<Pencil className="mr-2 h-4 w-4" /> {t("common.edit")}
					</DropdownMenuItem>
				)}
				{canDelete && (
					<DropdownMenuItem
						onClick={() => onDelete(promo.id)}
						className="text-destructive"
					>
						<Trash2 className="mr-2 h-4 w-4" /> {t("common.delete")}
					</DropdownMenuItem>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);

	const renderStatus = (promo: Promotion) => (
		<div className="flex items-center gap-2">
			{canEdit && (
				<Switch
					checked={promo.isActive}
					disabled={togglePending}
					className="after:-inset-x-2 after:-inset-y-3.5"
					aria-label={t("promotions.table.toggle_active", {
						name: promo.name,
					})}
					onCheckedChange={(v) => onToggleActive(promo, v)}
				/>
			)}
			<span
				className={`text-xs font-medium ${promo.isActive ? "text-foreground" : "text-muted-foreground"}`}
			>
				{promo.isActive
					? t("promotions.status.active")
					: t("promotions.status.inactive")}
			</span>
		</div>
	);

	return (
		<>
			{/* Mobile card list (< md) */}
			<div className="flex flex-col gap-3 md:hidden">
				{promotions.length === 0 ? (
					<div className="flex h-24 items-center justify-center border border-hairline bg-card px-4 text-center text-sm text-muted-foreground">
						{t("promotions.table.empty")}
					</div>
				) : (
					promotions.map((promo: Promotion) => (
						<div
							key={promo.id}
							className="flex flex-col gap-2.5 border border-hairline bg-card p-4"
						>
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0">
									<div className="text-sm font-medium text-foreground">
										{promo.name}
									</div>
									{promo.description && (
										<p className="text-xs text-muted-foreground">
											{promo.description}
										</p>
									)}
								</div>
								<div className="shrink-0 text-right">
									{renderDiscount(promo)}
								</div>
							</div>
							<div className="flex items-center justify-between gap-2 border-t border-hairline pt-2">
								{renderStatus(promo)}
								{hasAnyAction && (
									<div className="shrink-0">{renderActionsMenu(promo)}</div>
								)}
							</div>
						</div>
					))
				)}
			</div>

			{/* Desktop table (>= md) */}
			<div className="hidden rounded-sharp border bg-card md:block">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{t("promotions.table.name")}</TableHead>
							<TableHead>{t("promotions.table.discount")}</TableHead>
							<TableHead>{t("promotions.table.status")}</TableHead>
							{hasAnyAction && (
								<TableHead className="text-right">
									{t("promotions.table.actions")}
								</TableHead>
							)}
						</TableRow>
					</TableHeader>
					<TableBody>
						{promotions.length === 0 ? (
							<TableRow>
								<TableCell
									colSpan={hasAnyAction ? 4 : 3}
									className="h-24 text-center text-muted-foreground"
								>
									{t("promotions.table.empty")}
								</TableCell>
							</TableRow>
						) : (
							promotions.map((promo: Promotion) => (
								<TableRow key={promo.id}>
									<TableCell className="font-medium">
										<div className="flex flex-col">
											<span>{promo.name}</span>
											{promo.description && (
												<span className="text-sm text-muted-foreground">
													{promo.description}
												</span>
											)}
										</div>
									</TableCell>
									<TableCell>{renderDiscount(promo)}</TableCell>
									<TableCell>{renderStatus(promo)}</TableCell>
									{hasAnyAction && (
										<TableCell className="text-right">
											{renderActionsMenu(promo)}
										</TableCell>
									)}
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</div>
		</>
	);
}
