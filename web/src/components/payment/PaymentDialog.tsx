import { Banknote, Loader2, TicketPercent } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toPayManualPayload } from "@/lib/api/adapters";
import {
	useCancelOrderMutation,
	useConfirmManualPaymentMutation,
	useInitiateMidtransPaymentMutation,
	useOrderDetailQuery,
} from "@/lib/api/query/orders";
import {
	parsePaymentMethodConfig,
	paymentKind,
	usePaymentMethodsListQuery,
} from "@/lib/api/query/payment-methods";
import {
	useApplyPromotionMutation,
	usePromotionsListQuery,
} from "@/lib/api/query/promotions";
import { usePrinterSettingsQuery } from "@/lib/api/query/settings";
import { printerService } from "@/lib/printer";
import { toast } from "@/lib/toast";
import { formatNumber, formatRupiah } from "@/lib/utils";

const NO_PROMOTION = "none";

interface PaymentDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	orderId: string | null;
	onPaymentSuccess?: () => void;
	mode?: "checkout" | "payment";
	onCancelOrder?: () => void;
}

export function PaymentDialog({
	open,
	onOpenChange,
	orderId,
	onPaymentSuccess,
	mode = "checkout",
	onCancelOrder,
}: PaymentDialogProps) {
	const { t } = useTranslation();
	const [cancelDialogOpen, setCancelDialogOpen] = useState(false);

	const cancelOrderMutation = useCancelOrderMutation();

	const handleAttemptClose = (isOpen: boolean) => {
		if (!isOpen) {
			if (mode === "checkout" && orderId) {
				// Check if order is open is now checked in handleConfirmCancel or we assume it is open if checkout mode
				setCancelDialogOpen(true);
			} else {
				onOpenChange(false);
			}
		} else {
			onOpenChange(true);
		}
	};

	const handleConfirmCancel = async () => {
		if (!orderId) return;

		try {
			await cancelOrderMutation.mutateAsync({
				id: orderId,
				body: {
					cancellation_reason_id: 1,
					cancellation_notes: t("order.payment_dialog.cancelled_by_user"),
				},
			});
			onOpenChange(false);
			setCancelDialogOpen(false);
		} catch (error) {
			console.error(error);
		}
	};

	return (
		<>
			<Dialog open={open} onOpenChange={handleAttemptClose}>
				<DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto overflow-x-hidden">
					<DialogHeader>
						<DialogTitle>{t("order.payment_dialog.title")}</DialogTitle>
						<DialogDescription>
							{t("order.payment_dialog.desc")}
						</DialogDescription>
					</DialogHeader>

					{/* By rendering the form as a child component, state resets naturally on close */}
					<PaymentDialogForm
						open={open}
						onOpenChange={onOpenChange}
						orderId={orderId}
						onPaymentSuccess={onPaymentSuccess}
						mode={mode}
						onCancelOrder={onCancelOrder || (() => setCancelDialogOpen(true))}
						handleAttemptClose={handleAttemptClose}
					/>
				</DialogContent>
			</Dialog>

			<AlertDialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{t("order.cancel_confirm.title")}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{t("order.cancel_confirm.desc")}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel onClick={() => setCancelDialogOpen(false)}>
							{t("common.cancel")}
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleConfirmCancel}
							className="bg-destructive hover:bg-destructive/90"
						>
							{t("order.cancel_confirm.yes")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

interface PaymentDialogFormProps extends PaymentDialogProps {
	handleAttemptClose: (isOpen: boolean) => void;
}

function PaymentDialogForm({
	open,
	onOpenChange,
	orderId,
	onPaymentSuccess,
	mode,
	onCancelOrder,
	handleAttemptClose,
}: PaymentDialogFormProps) {
	const { t } = useTranslation();

	// State is naturally reset when parent DialogContent unmounts!
	const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<
		number | undefined
	>(undefined);
	const [cashReceived, setCashReceived] = useState<string>("");
	const [qrisUrl, setQrisUrl] = useState<string | null>(null);
	// One key per payment attempt (reset on method/amount change), so a double click replays the cached response.
	const payKey = useRef<string | null>(null);
	const payInFlight = useRef(false);

	const { data: order, isLoading: isLoadingOrder } = useOrderDetailQuery(
		orderId || "",
		{
			refetchInterval: open ? 3000 : false,
			enabled: !!orderId && open,
		},
	);

	const { data: paymentMethods } = usePaymentMethodsListQuery();
	const confirmManualPaymentMutation = useConfirmManualPaymentMutation();
	const initiateMidtransPaymentMutation = useInitiateMidtransPaymentMutation();
	const { data: printerSettings } = usePrinterSettingsQuery();
	const { data: promoList } = usePromotionsListQuery();
	const applyPromotionMutation = useApplyPromotionMutation();
	const promotions = (promoList?.promotions ?? []).filter(
		(p) => p.isActive && !p.deletedAt,
	);

	// Tabs only report changes, so the first method is selected until the user picks another.
	const activeMethodId = selectedPaymentMethod ?? paymentMethods?.[0]?.id;

	const handlePrint = async () => {
		if (!orderId) return;
		try {
			await printerService.printInvoice(orderId);
			toast.success(
				t("settings.printer.print_success", {
					defaultValue: "Print command sent",
				}),
			);
		} catch (error) {
			console.error(error);
			toast.error(
				t("settings.printer.print_failed", {
					defaultValue: "Failed to print receipt",
				}),
			);
		}
	};

	// Auto close
	useEffect(() => {
		if (open && order?.status === "paid") {
			if (printerSettings?.auto_print) {
				handlePrint();
			}
			if (onPaymentSuccess) onPaymentSuccess();
			onOpenChange(false);
			toast.success(t("order.success.payment_success"), {
				description: t("order.payment_dialog.midtrans_auto_confirm"),
				style: {
					background: "var(--success)",
					color: "var(--on-inverse)",
					border: "none",
				},
				action: { label: t("common.print"), onClick: () => handlePrint() },
			});
		}
	}, [order?.status, open]);

	const handlePayment = async () => {
		if (!orderId || !activeMethodId) {
			if (!activeMethodId) toast.error(t("order.errors.select_payment"));
			return;
		}

		const totalAmount = order?.net_total || 0;
		const kind = paymentKind(
			paymentMethods?.find((m) => m.id === activeMethodId),
		);

		if (kind === "qris") {
			await handleMidtrans();
			return;
		}

		const isCash = kind === "cash";
		const inputCash = Number(cashReceived);
		if (isCash && inputCash < totalAmount) {
			toast.error(t("order.errors.cash_insufficient"));
			return;
		}
		if (payInFlight.current) return;
		payInFlight.current = true;
		payKey.current ??= crypto.randomUUID();

		// Mutation onError already toasts the API message. Non-cash methods are confirmed for the order total.
		try {
			const paid = await confirmManualPaymentMutation.mutateAsync({
				id: orderId,
				body: toPayManualPayload(
					activeMethodId,
					isCash ? inputCash : totalAmount,
				),
				idempotencyKey: payKey.current,
			});
			payKey.current = null;
			if (printerSettings?.auto_print) handlePrint();
			if (onPaymentSuccess) onPaymentSuccess();
			onOpenChange(false);
			if (!isCash) {
				toast.success(t("order.success.payment_complete"), {
					action: { label: t("common.print"), onClick: () => handlePrint() },
				});
				return;
			}
			toast.success(
				`${t("order.success.payment_success")} ${formatRupiah(paid.change_due ?? 0)}`,
				{
					duration: 5000,
					description: `${t("order.success.received")}: ${formatRupiah(paid.cash_received ?? inputCash)} | ${t("order.total")}: ${formatRupiah(paid.net_total)}`,
					closeButton: true,
					position: "top-center",
					style: {
						background: "var(--success)",
						color: "var(--on-inverse)",
						border: "none",
					},
					action: { label: t("common.print"), onClick: () => handlePrint() },
				},
			);
		} catch (error) {
			console.error(error);
		} finally {
			payInFlight.current = false;
		}
	};

	// The order from the API is the source of truth: a failed call leaves the select on the old value. onError toasts once.
	const handleSelectPromotion = async (value: string) => {
		if (!orderId || applyPromotionMutation.isPending) return;
		const promotionId = value === NO_PROMOTION ? null : value;
		if (promotionId === (order?.applied_promotion_id ?? null)) return;
		try {
			await applyPromotionMutation.mutateAsync({ id: orderId, promotionId });
			// Net total changed: the next payment is a new attempt.
			payKey.current = null;
			setQrisUrl(null);
		} catch (error) {
			console.error(error);
		}
	};

	const handleMidtrans = async () => {
		if (!orderId) return;
		try {
			const response = await initiateMidtransPaymentMutation.mutateAsync({
				id: orderId,
			});
			const generateQrAction = response.actions?.find(
				// biome-ignore lint/suspicious/noExplicitAny: legacy any
				(action: any) => action.name === "generate-qr-code",
			);
			if (generateQrAction && generateQrAction.url) {
				setQrisUrl(generateQrAction.url);
				toast.success(t("order.payment_dialog.qris_generated"));
			} else {
				toast.error(t("order.payment_dialog.generate_qris_failed"));
			}
		} catch (error) {
			console.error(error);
		}
	};

	if (isLoadingOrder) {
		return (
			<div className="h-48 flex items-center justify-center">
				<Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
			</div>
		);
	}

	return (
		<>
			<div className="bg-muted/30 p-4 rounded-none space-y-3 mb-2">
				<div className="flex justify-between items-center text-sm">
					<span className="text-muted-foreground">{t("order.subtotal")}</span>
					<span className="font-mono">
						{formatRupiah(order?.gross_total || 0)}
					</span>
				</div>
				<div className="flex justify-between items-center text-sm">
					<span className="text-muted-foreground flex items-center gap-1">
						<TicketPercent className="w-3 h-3" />{" "}
						{t("order.payment_dialog.discount")}
					</span>
					<span className="text-primary font-mono">
						-{formatRupiah(order?.discount_amount || 0)}
					</span>
				</div>
				{(order?.service_charge_amount ?? 0) > 0 && (
					<div className="flex justify-between items-center text-sm">
						<span className="text-muted-foreground">
							{t("order.payment_dialog.service_charge")}
						</span>
						<span className="font-mono">
							{formatRupiah(order?.service_charge_amount || 0)}
						</span>
					</div>
				)}
				{(order?.tax_amount ?? 0) > 0 && (
					<div className="flex justify-between items-center text-sm">
						<span className="text-muted-foreground">
							{t("order.payment_dialog.tax")}
						</span>
						<span className="font-mono">
							{formatRupiah(order?.tax_amount || 0)}
						</span>
					</div>
				)}
				<div className="space-y-2 pt-2 border-t border-dashed">
					<Label htmlFor="payment-promotion" className="text-sm">
						{t("order.payment_dialog.promotion")}
					</Label>
					<Select
						value={order?.applied_promotion_id ?? NO_PROMOTION}
						onValueChange={handleSelectPromotion}
						disabled={applyPromotionMutation.isPending}
					>
						<SelectTrigger id="payment-promotion" className="w-full">
							<SelectValue
								placeholder={t("order.payment_dialog.promotion_none")}
							/>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value={NO_PROMOTION} className="min-h-11">
								{t("order.payment_dialog.promotion_none")}
							</SelectItem>
							{promotions.map((p) => {
								const tooSmall = (order?.gross_total ?? 0) < p.minOrderAmount;
								return (
									<SelectItem
										key={p.id}
										value={p.id}
										disabled={tooSmall}
										className="min-h-11"
									>
										{p.name}
										{tooSmall
											? ` (${t("order.payment_dialog.promotion_min", {
													amount: formatRupiah(p.minOrderAmount),
												})})`
											: ""}
									</SelectItem>
								);
							})}
						</SelectContent>
					</Select>
				</div>
				<div className="flex justify-between items-center font-bold text-sm border-t pt-2">
					<span>{t("order.total")}</span>
					<span className="text-primary font-mono">
						{formatRupiah(order?.net_total || 0)}
					</span>
				</div>
			</div>

			<div className="space-y-4">
				<Tabs
					value={paymentMethods?.find((m) => m.id === activeMethodId)?.name}
					onValueChange={(val) => {
						setSelectedPaymentMethod(
							paymentMethods?.find((m) => m.name === val)?.id,
						);
						setQrisUrl(null);
						payKey.current = null;
					}}
					className="w-full"
				>
					<TabsList className="grid w-full grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] group-data-horizontal/tabs:h-auto">
						{paymentMethods?.map((method) => (
							<TabsTrigger
								key={method.id}
								value={method.name || ""}
								className="text-sm h-11 whitespace-normal"
							>
								{method.name}
							</TabsTrigger>
						))}
					</TabsList>
					<div className="mt-4">
						{paymentMethods?.map((method) => {
							const kind = paymentKind(method);
							const cfg = parsePaymentMethodConfig(method.config);
							return (
								<TabsContent key={method.id} value={method.name || ""}>
									<div className="flex flex-col items-center p-4 border rounded-none bg-muted/10 gap-4">
										{kind === "cash" && (
											<div className="w-full max-w-xs space-y-4 pt-2">
												<div className="space-y-2">
													<label className="text-sm font-medium">
														{t("order.payment_dialog.cash_received")}
													</label>
													<Input
														// no-autofocus removed!
														type="text"
														inputMode="numeric"
														value={
															cashReceived
																? formatNumber(Number(cashReceived))
																: ""
														}
														onChange={(e) => {
															payKey.current = null;
															setCashReceived(
																e.target.value.replace(/\D/g, ""),
															);
														}}
														className="text-center text-xl font-bold h-12 font-mono"
														placeholder={t("order.payment_dialog.enter_amount")}
													/>
												</div>
												<div className="flex justify-between items-center text-sm py-3">
													<span className="text-muted-foreground">
														{t("order.payment_dialog.change")}
													</span>
													<span className="font-bold text-sm text-primary font-mono">
														{formatRupiah(
															Math.max(
																0,
																Number(cashReceived) - (order?.net_total || 0),
															),
														)}
													</span>
												</div>
											</div>
										)}

										{kind === "manual" && (
											<div className="flex flex-col items-center gap-2 py-2 w-full">
												<span className="text-sm text-muted-foreground text-center">
													{t("order.payment_dialog.manual_confirm_hint", {
														method: method.name,
													})}
												</span>
												{cfg.instructions && (
													<p className="w-full whitespace-pre-line rounded-none border border-border bg-background p-3 text-center text-xs text-foreground">
														{cfg.instructions}
													</p>
												)}
												<Button
													size="sm"
													className="w-full h-11"
													onClick={handlePayment}
													disabled={
														confirmManualPaymentMutation.isPending ||
														applyPromotionMutation.isPending
													}
												>
													{confirmManualPaymentMutation.isPending ? (
														<Loader2 className="h-4 w-4 animate-spin mr-2" />
													) : null}
													{t("order.payment_dialog.confirm_payment")}
												</Button>
											</div>
										)}

										{kind === "qris" && (
											<div className="bg-receipt p-2 rounded-none mt-2 mx-auto flex items-center justify-center">
												{qrisUrl ? (
													<div className="flex flex-col items-center gap-2">
														<div className="h-48 w-48">
															<img
																src={qrisUrl}
																alt={t("order.qr_code_alt")}
																className="w-full h-full object-contain"
															/>
														</div>
														<span className="text-sm text-muted-foreground font-medium">
															{t("order.payment_dialog.scan_qr_dynamic")}
														</span>
														<p className="text-xs text-muted-foreground break-all max-w-[200px] text-center mt-1 select-all">
															{qrisUrl}
														</p>
													</div>
												) : (
													<div className="flex flex-col items-center gap-2 py-4">
														{cfg.qrisImageUrl && (
															<div className="h-48 w-48 mb-2">
																<img
																	src={cfg.qrisImageUrl}
																	alt={method.name || t("order.qr_code_alt")}
																	className="w-full h-full object-contain"
																/>
															</div>
														)}
														<Button
															size="sm"
															className="h-11"
															onClick={handlePayment}
															disabled={
																initiateMidtransPaymentMutation.isPending
															}
														>
															{initiateMidtransPaymentMutation.isPending ? (
																<Loader2 className="h-4 w-4 animate-spin mr-2" />
															) : null}
															{t("order.payment_dialog.generate_qris")}
														</Button>
														<span className="text-sm text-muted-foreground text-center">
															{cfg.instructions ||
																t("order.payment_dialog.click_to_generate")}
														</span>
													</div>
												)}
											</div>
										)}
									</div>
								</TabsContent>
							);
						})}
					</div>
				</Tabs>
			</div>

			<DialogFooter className="gap-2 sm:justify-between">
				<div className="flex gap-2 w-full">
					{mode === "payment" && (
						<Button
							type="button"
							variant="destructive"
							className="h-11"
							onClick={onCancelOrder}
						>
							{t("order.payment_dialog.cancel_order_btn")}
						</Button>
					)}
					<Button
						type="button"
						variant="outline"
						className="flex-1 h-11"
						onClick={() => handleAttemptClose(false)}
					>
						{mode === "checkout"
							? t("order.payment_dialog.cancel")
							: t("order.payment_dialog.close")}
					</Button>

					{paymentKind(paymentMethods?.find((m) => m.id === activeMethodId)) ===
						"cash" && (
						<Button
							type="button"
							className="flex-1 h-11"
							onClick={handlePayment}
							disabled={
								!cashReceived ||
								confirmManualPaymentMutation.isPending ||
								applyPromotionMutation.isPending
							}
						>
							{confirmManualPaymentMutation.isPending ? (
								<Loader2 className="h-4 w-4 animate-spin mr-2" />
							) : (
								<Banknote className="h-4 w-4 mr-2" />
							)}
							{t("order.payment_dialog.pay")}
						</Button>
					)}
				</div>
			</DialogFooter>
		</>
	);
}
