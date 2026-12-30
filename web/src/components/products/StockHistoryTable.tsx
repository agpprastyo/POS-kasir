import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	type StockHistoryItem,
	useStockHistoryQuery,
} from "@/lib/api/query/products";
import { cn, formatDateTime } from "@/lib/utils";

interface StockHistoryTableProps {
	productId: string;
}

export const StockHistoryTable = ({ productId }: StockHistoryTableProps) => {
	const { t } = useTranslation();
	const [page, setPage] = useState(1);
	const limit = 10;

	const { data, isLoading } = useStockHistoryQuery(productId, { page, limit });

	const history = data?.history || [];
	const pagination = data?.pagination;

	if (isLoading) {
		return (
			<div className="space-y-2">
				<Skeleton className="h-10 w-full" />
				<Skeleton className="h-10 w-full" />
				<Skeleton className="h-10 w-full" />
			</div>
		);
	}

	if (!history || history.length === 0) {
		return (
			<div className="text-center py-8 text-muted-foreground">
				{t("products.stock_history.no_history", "Belum ada riwayat stok.")}
			</div>
		);
	}

	const getChangeTypeBadge = (type: string | undefined) => {
		const map: Record<string, string> = {
			sale: t("products.stock_history.type_sale", "Penjualan"),
			restock: t("products.stock_history.type_restock", "Stok Masuk"),
			correction: t("products.stock_history.type_correction", "Koreksi"),
			return: t("products.stock_history.type_return", "Retur"),
			damage: t("products.stock_history.type_damage", "Rusak/Hilang"),
		};

		let variant: "secondary" | "destructive" | "outline" = "outline";
		if (type === "sale" || type === "restock" || type === "return") {
			variant = "secondary";
		}
		if (type === "damage") variant = "destructive";

		return (
			<Badge variant={variant}>
				{map[type || ""] || t("products.stock_history.type_other", "Lainnya")}
			</Badge>
		);
	};

	const renderDelta = (amount?: number) => (
		<span
			className={cn(
				"font-mono font-medium tabular-nums",
				(amount || 0) > 0 ? "text-success" : "text-destructive",
			)}
		>
			{(amount || 0) > 0 ? `+${amount}` : amount}
		</span>
	);

	return (
		<div className="space-y-4">
			{/* Mobile card list (< md) */}
			<div className="flex flex-col gap-3 md:hidden">
				{history.map((item: StockHistoryItem) => (
					<div
						key={item.id}
						className="flex flex-col gap-1.5 border border-hairline bg-card p-4"
					>
						<div className="flex items-center justify-between gap-2">
							<span className="font-mono text-xs text-muted-foreground tabular-nums">
								{item.created_at ? formatDateTime(item.created_at) : "-"}
							</span>
							{getChangeTypeBadge(item.change_type)}
						</div>
						<div className="flex items-center justify-between gap-2 text-sm">
							<div className="flex items-center gap-2">
								{renderDelta(item.change_amount)}
								<span className="font-mono text-xs text-muted-foreground tabular-nums">
									({item.previous_stock} →{" "}
									<span className="font-medium text-foreground">
										{item.current_stock}
									</span>
									)
								</span>
							</div>
						</div>
						{item.note && (
							<p className="line-clamp-2 text-xs text-muted-foreground">
								{item.note}
							</p>
						)}
					</div>
				))}
			</div>

			{/* Desktop table (>= md) */}
			<div className="hidden rounded-sharp border md:block">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{t("products.stock_history.date", "Waktu")}</TableHead>
							<TableHead>{t("products.stock_history.type", "Tipe")}</TableHead>
							<TableHead>
								{t("products.stock_history.amount", "Jumlah")}
							</TableHead>
							<TableHead>
								{t("products.stock_history.initial_stock", "Stok Awal")}
							</TableHead>
							<TableHead>
								{t("products.stock_history.final_stock", "Stok Akhir")}
							</TableHead>
							<TableHead>
								{t("products.stock_history.note", "Catatan")}
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{history.map((item: StockHistoryItem) => (
							<TableRow key={item.id}>
								<TableCell className="font-mono text-xs tabular-nums">
									{item.created_at ? formatDateTime(item.created_at) : "-"}
								</TableCell>
								<TableCell>{getChangeTypeBadge(item.change_type)}</TableCell>
								<TableCell>{renderDelta(item.change_amount)}</TableCell>
								<TableCell className="font-mono tabular-nums">
									{item.previous_stock}
								</TableCell>
								<TableCell className="font-mono font-medium tabular-nums">
									{item.current_stock}
								</TableCell>
								<TableCell
									className="max-w-[200px] truncate"
									title={item.note || ""}
								>
									{item.note || "-"}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>

			{(pagination?.total_page || 1) > 1 && (
				<div className="flex items-center justify-end space-x-2 py-4">
					<Button
						variant="outline"
						size="sm"
						onClick={() => setPage((old) => Math.max(old - 1, 1))}
						disabled={page === 1}
					>
						<ChevronLeft className="h-4 w-4 mr-2" />
						{t("pagination.previous")}
					</Button>
					<div className="text-sm">
						{t("pagination.page_info", {
							current: pagination?.current_page || 1,
							total: pagination?.total_page || 1,
						})}
					</div>
					<Button
						variant="outline"
						size="sm"
						onClick={() => setPage((old) => old + 1)}
						disabled={page >= (pagination?.total_page || 1)}
					>
						{t("pagination.next")}
						<ChevronRight className="h-4 w-4 ml-2" />
					</Button>
				</div>
			)}
		</div>
	);
};
