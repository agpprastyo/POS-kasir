import type { OrderStatus } from "@lokakas/shared";
import {
	Banknote,
	Loader2,
	ShoppingBag,
	Utensils,
	XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
} from "@/components/ui/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { formatRupiah, formatTime } from "@/lib/utils";

// Terminal states in the Worker (`ORDER_TRANSITIONS` in api/src/routes/orders.ts):
// nothing can be paid or cancelled from these.
const isFinalStatus = (status?: string) =>
	status === "paid" || status === "cancelled" || status === "refunded";

interface TransactionTableProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	orders: any[];
	isLoading: boolean;
	userMap: Map<string, string>;
	mutatingOrderId: string | null;
	handleStatusUpdate: (id: string, newStatus: OrderStatus) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	handleOpenPayment: (order: any) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	handleOpenCancel: (order: any) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	handleOpenRefund: (order: any) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	canUpdateStatus: boolean;
	canCancel: boolean;
	canRefund: boolean;
	canPay: boolean;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function TransactionTable({
	orders,
	isLoading,
	userMap,
	mutatingOrderId,
	handleStatusUpdate,
	handleOpenPayment,
	handleOpenCancel,
	handleOpenRefund,
	canUpdateStatus,
	canCancel,
	canRefund,
	canPay,
	t,
}: TransactionTableProps) {
	if (isLoading) {
		return (
			<div className="h-48 flex items-center justify-center">
				<Loader2 className="h-8 w-8 animate-spin text-primary/50" />
			</div>
		);
	}

	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	const renderStatusBadge = (order: any) => (
		<span
			className={`inline-flex items-center px-2 py-0.5 font-mono text-xs font-medium ${
				order.status === "paid"
					? "bg-panel text-foreground"
					: order.status === "cancelled"
						? "bg-destructive/10 text-destructive"
						: order.status === "refunded"
							? "bg-panel text-muted-foreground"
							: "bg-muted text-foreground"
			}`}
		>
			{order.status ? t(`transactions.status.${order.status}`) : order.status}
		</span>
	);

	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	const renderActions = (order: any) => (
		<>
			{canPay && !isFinalStatus(order.status) && (
				<Button
					size="sm"
					variant="default"
					className="h-9 gap-1"
					onClick={() => handleOpenPayment(order)}
				>
					<Banknote className="h-3.5 w-3.5" />
					{t("transactions.actions_button.pay")}
				</Button>
			)}
			{canCancel && !isFinalStatus(order.status) && (
				<Button
					size="sm"
					variant="destructive"
					className="h-9 gap-1"
					onClick={() => handleOpenCancel(order)}
				>
					<XCircle className="h-3.5 w-3.5" />
					{t("transactions.actions_button.cancel")}
				</Button>
			)}
			{canRefund && order.is_paid && order.status !== "cancelled" && (
				<Button
					size="sm"
					variant="destructive"
					className="h-9 gap-1"
					onClick={() => handleOpenRefund(order)}
				>
					<XCircle className="h-3.5 w-3.5" />
					{t("transactions.actions_button.refund", "Refund")}
				</Button>
			)}
		</>
	);

	const renderOrderType = (type?: string) =>
		type
			? t(`order.order_type.${type}`, {
					defaultValue: type.replace("_", " "),
				})
			: "-";

	return (
		<>
			{/* Mobile card list (< md) */}
			<div className="flex flex-col gap-3 md:hidden">
				{orders.length === 0 ? (
					<div className="flex h-32 items-center justify-center border border-hairline bg-card px-4 text-center text-sm text-muted-foreground">
						{t("transactions.table.no_data")}
					</div>
				) : (
					orders.map((order) => (
						<div
							key={order.id}
							className="flex flex-col gap-3 border border-hairline bg-card p-4"
						>
							<div className="flex items-center justify-between gap-2">
								<div className="flex min-w-0 items-center gap-2">
									<span className="inline-flex shrink-0 items-center bg-panel px-2 py-0.5 font-mono text-sm font-medium text-foreground">
										{order.queue_number}
									</span>
									<span className="truncate font-mono text-xs text-muted-foreground tabular-nums">
										{order.created_at ? formatTime(order.created_at) : ""}
									</span>
								</div>
								{renderStatusBadge(order)}
							</div>

							<div className="flex flex-col gap-1 text-sm text-muted-foreground">
								<div className="flex items-center gap-1.5 text-xs">
									{order.type === "dine_in" ? (
										<Utensils className="size-3.5 shrink-0" />
									) : (
										<ShoppingBag className="size-3.5 shrink-0" />
									)}
									<span>{renderOrderType(order.type)}</span>
									<span>·</span>
									<span className="truncate">
										{userMap.get(order.user_id || "") || "-"}
									</span>
								</div>
								{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
								{order.items?.slice(0, 2).map((item: any, idx: number) => (
									<span key={`${order.id}-item-${idx}`} className="truncate">
										{item.quantity}x{" "}
										<span className="text-foreground">{item.product_name}</span>
									</span>
								))}
								{(order.items?.length || 0) > 2 && (
									<span className="text-xs text-muted-foreground">
										{t("transactions.more_items", {
											count: (order.items?.length || 0) - 2,
											defaultValue: `+${(order.items?.length || 0) - 2} lainnya`,
										})}
									</span>
								)}
							</div>

							<div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2.5">
								<div className="flex items-center gap-2">
									<span className="font-mono text-sm font-medium tabular-nums text-foreground">
										{formatRupiah(order.net_total || 0)}
									</span>
									{!order.is_paid && !isFinalStatus(order.status) && (
										<Badge variant="secondary" className="h-5 text-xs">
											{t("transactions.status_badge.unpaid")}
										</Badge>
									)}
								</div>
								<div className="flex flex-wrap items-center justify-end gap-2">
									{renderActions(order)}
								</div>
							</div>
						</div>
					))
				)}
			</div>

			{/* Desktop table (>= md) */}
			<div className="hidden md:block">
				<Table>
					<TableHeader>
						<TableRow className="bg-muted/50">
							<TableHead className="w-[88px]">
								{t("transactions.table.queue")}
							</TableHead>
							<TableHead className="w-[120px]">
								{t("transactions.table.type")}
							</TableHead>
							<TableHead className="w-[120px]">
								{t("transactions.table.cashier")}
							</TableHead>
							<TableHead className="min-w-[160px] max-w-[240px]">
								{t("transactions.table.items")}
							</TableHead>
							<TableHead className="w-[130px]">
								{t("transactions.table.total")}
							</TableHead>
							<TableHead className="w-[120px]">
								{t("transactions.table.status")}
							</TableHead>
							<TableHead className="text-right">
								{t("transactions.table.action")}
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{orders.length === 0 ? (
							<TableRow>
								<TableCell
									colSpan={7}
									className="h-32 text-center text-muted-foreground"
								>
									{t("transactions.table.no_data")}
								</TableCell>
							</TableRow>
						) : (
							orders.map((order) => (
								<TableRow key={order.id} className="hover:bg-muted/30">
									<TableCell className="font-medium">
										<div className="inline-flex items-center whitespace-nowrap bg-panel px-2 py-1 font-mono text-sm text-foreground">
											{order.queue_number}
										</div>
									</TableCell>
									<TableCell>
										<div className="flex items-center gap-2">
											{order.type === "dine_in" ? (
												<Utensils className="size-4 shrink-0 text-muted-foreground" />
											) : (
												<ShoppingBag className="size-4 shrink-0 text-muted-foreground" />
											)}
											<div className="flex flex-col">
												<span className="text-sm font-medium">
													{renderOrderType(order.type)}
												</span>
												<span className="font-mono text-xs text-muted-foreground tabular-nums">
													{order.created_at ? formatTime(order.created_at) : ""}
												</span>
											</div>
										</div>
									</TableCell>
									<TableCell>
										<div className="flex items-center gap-2">
											<div className="flex size-6 shrink-0 items-center justify-center rounded-sharp bg-muted text-xs font-medium">
												{userMap
													.get(order.user_id || "")
													?.slice(0, 1)
													.toUpperCase()}
											</div>
											<span className="truncate text-sm">
												{userMap.get(order.user_id || "") || "-"}
											</span>
										</div>
									</TableCell>
									<TableCell className="min-w-[160px] max-w-[240px]">
										<div className="flex flex-col gap-1 text-sm text-muted-foreground">
											{order.items
												?.slice(0, 2)
												// biome-ignore lint/suspicious/noExplicitAny: legacy any
												.map((item: any, idx: number) => (
													<span
														key={`${order.id}-dt-item-${idx}`}
														className="block truncate"
													>
														{item.quantity}x{" "}
														<span className="text-foreground">
															{item.product_name}
														</span>
														{item.note && (
															<span className="block max-w-xs truncate text-xs text-muted-foreground">
																{item.note}
															</span>
														)}
													</span>
												))}
											{(order.items?.length || 0) > 2 && (
												<span className="text-xs text-muted-foreground">
													{t("transactions.more_items", {
														count: (order.items?.length || 0) - 2,
														defaultValue: `+${(order.items?.length || 0) - 2} lainnya`,
													})}
												</span>
											)}
										</div>
									</TableCell>
									<TableCell className="font-mono text-sm font-medium tabular-nums">
										<div className="flex flex-col items-start gap-1">
											<span>{formatRupiah(order.net_total || 0)}</span>
											{!order.is_paid && !isFinalStatus(order.status) && (
												<Badge variant="secondary" className="h-5 text-xs">
													{t("transactions.status_badge.unpaid")}
												</Badge>
											)}
										</div>
									</TableCell>
									<TableCell>
										{isFinalStatus(order.status) || !canUpdateStatus ? (
											renderStatusBadge(order)
										) : (
											<Select
												value={order.status}
												disabled={mutatingOrderId === order.id}
												onValueChange={(val) => {
													if (
														order.id &&
														val !== "paid" &&
														val !== "cancelled"
													) {
														handleStatusUpdate(order.id, val as OrderStatus);
													}
												}}
											>
												<SelectTrigger className="h-10 w-[120px] border-none bg-transparent p-0 hover:bg-muted focus:ring-0">
													<Badge
														variant="secondary"
														className="min-w-0 flex-1 cursor-pointer justify-center gap-2 capitalize"
													>
														{mutatingOrderId === order.id && (
															<Loader2 className="h-3 w-3 animate-spin" />
														)}
														{order.status
															? t(`transactions.status.${order.status}`)
															: order.status}
													</Badge>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value={"open"}>
														{t("transactions.status.open")}
													</SelectItem>
													<SelectItem value={"in_progress"}>
														{t("transactions.status.in_progress")}
													</SelectItem>
													<SelectItem value="ready">
														{t("transactions.status.ready")}
													</SelectItem>
												</SelectContent>
											</Select>
										)}
									</TableCell>
									<TableCell className="text-right">
										<div className="flex items-center justify-end gap-1.5">
											{renderActions(order)}
										</div>
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</div>
		</>
	);
}
