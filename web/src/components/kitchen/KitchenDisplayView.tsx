import { CheckCircle2, ChefHat, Clock, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	type KitchenItemStatus,
	useOrdersListQuery,
	useUpdateKitchenStatusMutation,
} from "@/lib/api/query/orders";
import { cn, formatTime } from "@/lib/utils";

const NEXT_STATUS: Record<KitchenItemStatus, KitchenItemStatus | null> = {
	pending: "preparing",
	preparing: "ready",
	ready: "served",
	served: null,
};

const STATUS_LABEL: Record<KitchenItemStatus, string> = {
	pending: "Menunggu",
	preparing: "Dimasak",
	ready: "Siap",
	served: "Diantar",
};

export function KitchenDisplayView() {
	const { data, isLoading } = useOrdersListQuery({
		statuses: ["open", "in_progress", "ready"],
		limit: 50,
	});
	const updateStatus = useUpdateKitchenStatusMutation();

	const orders = data?.orders ?? [];

	if (isLoading) {
		return (
			<div className="flex h-48 items-center justify-center border border-hairline bg-card text-sm text-muted-foreground">
				Memuat antrean dapur...
			</div>
		);
	}

	if (orders.length === 0) {
		return (
			<div className="flex h-48 flex-col items-center justify-center gap-2 border border-hairline bg-card text-muted-foreground">
				<ChefHat className="size-8" strokeWidth={1.5} />
				<p className="text-sm">Tidak ada pesanan aktif di dapur.</p>
			</div>
		);
	}

	return (
		<div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
			{/* biome-ignore lint/suspicious/noExplicitAny: legacy order shape */}
			{orders.map((order: any) => (
				<div
					key={order.id}
					className="flex flex-col border border-hairline bg-card"
				>
					<div className="flex items-center justify-between gap-2 border-b border-hairline bg-panel px-4 py-3">
						<div className="flex min-w-0 items-center gap-2">
							<span className="font-mono text-sm font-medium text-foreground">
								{order.queue_number || order.id?.slice(0, 6)}
							</span>
							<span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
								<Utensils className="size-3.5" />
								{order.type === "dine_in" ? "Makan di Tempat" : "Bawa Pulang"}
							</span>
						</div>
						{order.created_at && (
							<span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs text-muted-foreground tabular-nums">
								<Clock className="size-3.5" />
								{formatTime(order.created_at)}
							</span>
						)}
					</div>

					<div className="divide-y divide-hairline">
						{/* biome-ignore lint/suspicious/noExplicitAny: legacy order item shape */}
						{(order.items ?? []).map((item: any) => {
							const status: KitchenItemStatus =
								(item.kitchen_status as KitchenItemStatus) ||
								(item.kitchenStatus as KitchenItemStatus) ||
								"pending";
							const next = NEXT_STATUS[status];

							return (
								<div
									key={item.id}
									className="flex items-center justify-between gap-3 px-4 py-3"
								>
									<div className="min-w-0">
										<div className="flex items-baseline gap-2">
											<span className="font-mono text-sm font-medium tabular-nums text-foreground">
												{item.quantity}x
											</span>
											<span className="truncate text-sm font-medium text-foreground">
												{item.product_name || item.productName}
											</span>
										</div>
										{item.note && (
											<p className="truncate text-xs text-muted-foreground">
												{item.note}
											</p>
										)}
										<span
											className={cn(
												"mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-xs",
												status === "ready" || status === "served"
													? "bg-panel text-success"
													: status === "preparing"
														? "bg-panel text-warning"
														: "bg-muted text-muted-foreground",
											)}
										>
											{status === "served" && (
												<CheckCircle2 className="size-3" />
											)}
											{STATUS_LABEL[status]}
										</span>
									</div>

									{next && order.id && item.id && (
										<Button
											size="sm"
											variant={next === "ready" ? "default" : "outline"}
											className="h-9 shrink-0"
											disabled={updateStatus.isPending}
											onClick={() =>
												updateStatus.mutate({
													orderId: order.id,
													itemId: item.id,
													kitchenStatus: next,
												})
											}
										>
											{STATUS_LABEL[next]}
										</Button>
									)}
								</div>
							);
						})}
					</div>
				</div>
			))}
		</div>
	);
}
