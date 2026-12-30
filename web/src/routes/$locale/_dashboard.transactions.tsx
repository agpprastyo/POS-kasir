import type { OrderStatus } from "@lokakas/shared";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CheckCircle2, ChefHat, Clock, List, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { KitchenDisplayView } from "@/components/kitchen/KitchenDisplayView";
import { NewPagination } from "@/components/pagination.tsx";
import { PaymentDialog } from "@/components/payment/PaymentDialog";
import { CancellationDialog } from "@/components/transactions/CancellationDialog";
import { RefundDialog } from "@/components/transactions/RefundDialog";
import { TransactionFilters } from "@/components/transactions/TransactionFilters";
import { TransactionTable } from "@/components/transactions/TransactionTable";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCancellationReasonsListQuery } from "@/lib/api/query/cancel-reason";
import {
	ordersListQueryOptions,
	useCancelOrderMutation,
	useConfirmManualPaymentMutation,
	useInitiateMidtransPaymentMutation,
	useRefundOrderMutation,
	useUpdateOrderStatusMutation,
} from "@/lib/api/query/orders";
import { useUsersListQuery } from "@/lib/api/query/user";
import { guardRoute } from "@/lib/auth/route-guard";
import { enumSearch, numSearch, strSearch } from "@/lib/searchParams";
import { toast } from "@/lib/toast";

const STATUSES = ["active", "kitchen", "paid", "cancelled", "all"] as const;

export const Route = createFileRoute("/$locale/_dashboard/transactions")({
	beforeLoad: guardRoute("/$locale/transactions"),
	validateSearch: (search) => ({
		page: numSearch(search.page, 1),
		limit: numSearch(search.limit, 10, 1),
		status: enumSearch(search.status, STATUSES, "active"),
		user_id: strSearch(search.user_id),
	}),
	loaderDeps: ({ search }) => ({
		page: search.page,
		limit: search.limit,
		status: search.status,
		user_id: search.user_id,
	}),
	component: TransactionsPage,
});

type OrderWithItems = {
	id?: string;
	status?: OrderStatus;
	created_at?: string;
	net_total?: number;
	user_id?: string;
	type?: string;
	items?: Array<{
		product_name: string;
		quantity: number;
		product_option_name?: string;
		price: number;
		note?: string | null;
	}>;
	payment_amount?: number;
	queue_number?: string;
	is_paid?: boolean;
};

function TransactionsPage() {
	const { t } = useTranslation();
	const navigate = useNavigate({ from: Route.fullPath });
	const searchParams = Route.useSearch();

	// Derived state from search params
	const selectedTab = searchParams.status || "active";
	const selectedUserId = searchParams.user_id || "all";
	const page = searchParams.page;
	const limit = searchParams.limit;

	// Fetch Users for Filter
	// `GET /users` is manager+; for cashier the query stays disabled and the filter is hidden.
	const { data: usersData, isAllowed: canListUsers } = useUsersListQuery({
		page: 1,
		limit: 100,
	});
	const users = usersData?.users || [];

	// Create Map for User ID -> Username
	const userMap = useMemo(() => {
		const map = new Map<string, string>();
		users.forEach((u) => {
			if (u.id) map.set(u.id, u.username || "Unknown");
		});
		return map;
	}, [users]);

	// Map tab to API statuses
	const statusesFilter = useMemo(() => {
		if (selectedTab === "active") return ["open", "in_progress", "ready"];
		if (selectedTab === "paid") return ["paid"];
		if (selectedTab === "cancelled") return ["cancelled"];
		return undefined; // 'all'
	}, [selectedTab]);

	// Fetch Orders
	const { data, isLoading } = useQuery(
		ordersListQueryOptions({
			page,
			limit,
			statuses: statusesFilter,
			userId: selectedUserId === "all" ? undefined : selectedUserId,
		}),
	);

	const orders = (data?.orders || []) as OrderWithItems[];
	const pagination = data?.pagination || { total_pages: 1, current_page: 1 };

	// Payment Dialog State
	const [isPaymentOpen, setIsPaymentOpen] = useState(false);
	const [selectedOrder, setSelectedOrder] = useState<OrderWithItems | null>(
		null,
	);

	// Cancellation Dialog State
	const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false);
	const [orderToCancel, setOrderToCancel] = useState<OrderWithItems | null>(
		null,
	);
	const [cancelReasonId, setCancelReasonId] = useState<string>("");
	const [cancelNotes, setCancelNotes] = useState("");

	const { data: cancellationReasons } = useCancellationReasonsListQuery();
	const updateOrderStatusMutation = useUpdateOrderStatusMutation();
	const cancelOrderMutation = useCancelOrderMutation();
	const refundOrderMutation = useRefundOrderMutation();
	const manualPaymentMutation = useConfirmManualPaymentMutation();
	const midtransMutation = useInitiateMidtransPaymentMutation();

	const canUpdateStatus = updateOrderStatusMutation.isAllowed;
	const canCancel = cancelOrderMutation.isAllowed;
	const canRefund = refundOrderMutation.isAllowed;
	const canPay = manualPaymentMutation.isAllowed || midtransMutation.isAllowed;

	// Refund Dialog State
	const [isRefundDialogOpen, setIsRefundDialogOpen] = useState(false);
	const [orderToRefund, setOrderToRefund] = useState<OrderWithItems | null>(
		null,
	);
	const [refundReason, setRefundReason] = useState("");

	const [mutatingOrderId, setMutatingOrderId] = useState<string | null>(null);

	const handleStatusUpdate = async (id: string, newStatus: OrderStatus) => {
		setMutatingOrderId(id);
		const promise = updateOrderStatusMutation.mutateAsync({
			id,
			body: { status: newStatus },
		});

		toast.promise(promise, {
			loading: t("common.loading", "Updating status..."),
			success: t("order.status_updated", "Status updated successfully"),
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			error: (err: any) => {
				const msg =
					err.response?.data?.message ||
					err.message ||
					"Failed to update status";
				return `Error: ${msg}`;
			},
			finally: () => setMutatingOrderId(null),
		});

		try {
			await promise;
		} catch (error) {
			console.error(error);
		}
	};

	const handleOpenPayment = (order: OrderWithItems) => {
		setSelectedOrder(order);
		setIsPaymentOpen(true);
	};

	const handleOpenCancel = (order: OrderWithItems) => {
		setOrderToCancel(order);
		setCancelReasonId("");
		setCancelNotes("");
		setIsCancelDialogOpen(true);
	};

	const handleConfirmCancel = async () => {
		if (!orderToCancel?.id || !cancelReasonId) return;

		try {
			await cancelOrderMutation.mutateAsync({
				id: orderToCancel.id,
				body: {
					cancellation_reason_id: Number(cancelReasonId),
					cancellation_notes: cancelNotes,
				},
			});
			// Success toast handled by mutation
			setIsCancelDialogOpen(false);
			setOrderToCancel(null);
		} catch (error) {
			console.error(error);
		}
	};

	const handleOpenRefund = (order: OrderWithItems) => {
		setOrderToRefund(order);
		setRefundReason("");
		setIsRefundDialogOpen(true);
	};

	const handleConfirmRefund = async () => {
		if (!orderToRefund?.id || !refundReason) return;

		try {
			await refundOrderMutation.mutateAsync({
				id: orderToRefund.id,
				body: { reason: refundReason },
			});
			setIsRefundDialogOpen(false);
			setOrderToRefund(null);
		} catch (error) {
			console.error(error);
		}
	};

	const handleTabChange = (value: string) => {
		navigate({
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			search: (prev) => ({ ...prev, status: value as any, page: 1 }),
		});
	};

	const handleUserChange = (value: string) => {
		navigate({
			search: (prev) => ({
				...prev,
				user_id: value === "all" ? undefined : value,
				page: 1,
			}),
		});
	};

	const handlePageChange = (newPage: number) => {
		navigate({
			search: (prev) => ({ ...prev, page: newPage }),
		});
	};

	return (
		<div className="flex flex-col gap-6  mx-auto w-full">
			<TransactionFilters
				users={users}
				showUserFilter={canListUsers}
				selectedUserId={selectedUserId}
				onUserChange={handleUserChange}
				t={t}
			/>

			<div className="space-y-4">
				<Tabs
					value={selectedTab}
					onValueChange={handleTabChange}
					className="w-full"
				>
					<TabsList className="flex w-full overflow-x-auto justify-start h-auto p-1 gap-1 bg-muted/20">
						<TabsTrigger value="active" className="shrink-0">
							<Clock />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("transactions.tabs.active")}
							</span>
						</TabsTrigger>
						<TabsTrigger value="kitchen" className="shrink-0">
							<ChefHat />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("transactions.tabs.kitchen", "Dapur")}
							</span>
						</TabsTrigger>
						<TabsTrigger value="paid" className="shrink-0">
							<CheckCircle2 />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("transactions.tabs.history")}
							</span>
						</TabsTrigger>
						<TabsTrigger value="cancelled" className="shrink-0">
							<XCircle />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("transactions.tabs.cancelled")}
							</span>
						</TabsTrigger>
						<TabsTrigger value="all" className="shrink-0">
							<List />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("transactions.status.all")}
							</span>
						</TabsTrigger>
					</TabsList>
				</Tabs>

				{selectedTab === "kitchen" ? (
					<KitchenDisplayView />
				) : (
					<>
						<div className="rounded-sharp border-0 bg-card overflow-hidden">
							<TransactionTable
								orders={orders}
								isLoading={isLoading}
								userMap={userMap}
								mutatingOrderId={mutatingOrderId}
								handleStatusUpdate={handleStatusUpdate}
								handleOpenPayment={handleOpenPayment}
								handleOpenCancel={handleOpenCancel}
								handleOpenRefund={handleOpenRefund}
								canUpdateStatus={canUpdateStatus}
								canCancel={canCancel}
								canRefund={canRefund}
								canPay={canPay}
								t={t}
							/>
						</div>

						{pagination && (
							<NewPagination
								pagination={pagination}
								onClickPrev={() =>
									handlePageChange((pagination.current_page || 1) - 1)
								}
								onClickNext={() =>
									handlePageChange((pagination.current_page || 1) + 1)
								}
							/>
						)}
					</>
				)}
			</div>

			{/* Payment Dialog Component */}
			<PaymentDialog
				open={isPaymentOpen}
				onOpenChange={setIsPaymentOpen}
				orderId={selectedOrder?.id || null}
				onPaymentSuccess={() => {
					setIsPaymentOpen(false);
					setSelectedOrder(null);
				}}
				mode="payment"
				onCancelOrder={() => {
					setIsPaymentOpen(false);
					if (selectedOrder) handleOpenCancel(selectedOrder);
				}}
			/>

			{/* Cancellation Dialog */}
			<CancellationDialog
				open={isCancelDialogOpen}
				onOpenChange={setIsCancelDialogOpen}
				order={orderToCancel}
				cancellationReasons={cancellationReasons}
				cancelReasonId={cancelReasonId}
				setCancelReasonId={setCancelReasonId}
				cancelNotes={cancelNotes}
				setCancelNotes={setCancelNotes}
				onConfirm={handleConfirmCancel}
				isPending={cancelOrderMutation.isPending}
				t={t}
			/>

			{/* Refund Dialog */}
			<RefundDialog
				open={isRefundDialogOpen}
				onOpenChange={setIsRefundDialogOpen}
				order={orderToRefund}
				refundReason={refundReason}
				setRefundReason={setRefundReason}
				onConfirm={handleConfirmRefund}
				isPending={refundOrderMutation.isPending}
				t={t}
			/>
		</div>
	);
}
