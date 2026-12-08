import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { POSKasirInternalPromotionsRepositoryDiscountType } from "@/lib/api/generated";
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

	return (
		<div className="rounded-sharp border bg-card">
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
								<TableCell>
									<div className="flex flex-col">
										<span className="font-bold">
											{promo.discount_type ===
											POSKasirInternalPromotionsRepositoryDiscountType.DiscountTypePercentage
												? `${promo.discount_value}%`
												: formatRupiah(promo.discount_value)}
										</span>
										{promo.max_discount_amount &&
											promo.max_discount_amount > 0 && (
												<span className="text-sm text-muted-foreground">
													{t("promotions.table.max")}{" "}
													{formatRupiah(promo.max_discount_amount)}
												</span>
											)}
									</div>
								</TableCell>
								<TableCell>
									<div className="flex items-center gap-2">
										{canEdit && (
											<Switch
												checked={promo.is_active}
												disabled={togglePending}
												className="after:-inset-x-2 after:-inset-y-3.5"
												aria-label={t("promotions.table.toggle_active", {
													name: promo.name,
												})}
												onCheckedChange={(v) => onToggleActive(promo, v)}
											/>
										)}
										<Badge variant={promo.is_active ? "default" : "secondary"}>
											{promo.is_active
												? t("promotions.status.active")
												: t("promotions.status.inactive")}
										</Badge>
									</div>
								</TableCell>
								{hasAnyAction && (
									<TableCell className="text-right">
										<DropdownMenu>
											<DropdownMenuTrigger asChild>
												<Button variant="ghost" className="size-11 p-0">
													<span className="sr-only">
														{t("promotions.actions.open_menu")}
													</span>
													<MoreHorizontal className="h-4 w-4" />
												</Button>
											</DropdownMenuTrigger>
											<DropdownMenuContent align="end">
												<DropdownMenuLabel>
													{t("common.actions")}
												</DropdownMenuLabel>
												{canEdit && (
													<DropdownMenuItem onClick={() => onEdit(promo)}>
														<Pencil className="mr-2 h-4 w-4" />{" "}
														{t("common.edit")}
													</DropdownMenuItem>
												)}
												{canDelete && (
													<DropdownMenuItem
														onClick={() => onDelete(promo.id)}
														className="text-destructive"
													>
														<Trash2 className="mr-2 h-4 w-4" />{" "}
														{t("common.delete")}
													</DropdownMenuItem>
												)}
											</DropdownMenuContent>
										</DropdownMenu>
									</TableCell>
								)}
							</TableRow>
						))
					)}
				</TableBody>
			</Table>
		</div>
	);
}
