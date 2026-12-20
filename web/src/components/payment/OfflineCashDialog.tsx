import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CartItem } from "@/components/orders/CartContent";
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
import { toCreateOrderPayload } from "@/lib/api/adapters";
import { meQueryOptions } from "@/lib/api/query/auth";
import {
	paymentKind,
	usePaymentMethodsListQuery,
} from "@/lib/api/query/payment-methods";
import type { UiOrderType } from "@/lib/api/types";
import { toast } from "@/lib/toast";
import { formatNumber, formatRupiah } from "@/lib/utils";

interface Props {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	cart: CartItem[];
	orderType: UiOrderType;
	customerId: string | null;
	/** Set when an online attempt lost its answer: keeps the queued sale from duplicating it. */
	clientOrderId?: string;
	onQueued: () => void;
}

type Receipt = { ref: string; cash: number };

/** Offline checkout: Tunai only, no promo; enqueues to the outbox and shows the temp receipt. */
export default function OfflineCashDialog({
	open,
	onOpenChange,
	cart,
	orderType,
	customerId,
	clientOrderId,
	onQueued,
}: Props) {
	const { t } = useTranslation();
	const qc = useQueryClient();
	const { data: methods } = usePaymentMethodsListQuery();
	const [cash, setCash] = useState("");
	const [busy, setBusy] = useState(false);
	const [receipt, setReceipt] = useState<Receipt>();
	const lines = cart.map((i) => ({
		name: i.variant
			? `${i.product.name} (${i.variant.name})`
			: (i.product.name ?? ""),
		quantity: i.quantity,
		price: (i.product.price ?? 0) + (i.variant?.additional_price ?? 0),
	}));
	const total = lines.reduce((n, l) => n + l.price * l.quantity, 0);
	const cashMethod = methods?.find((m) => paymentKind(m.name) === "cash");

	const submit = async () => {
		const userId = qc.getQueryData(meQueryOptions().queryKey)?.id;
		if (!cashMethod?.id || !userId)
			return toast.error(t("offline.catalog_empty"));
		if (!(Number(cash) >= total && Number.isSafeInteger(Number(cash))))
			return toast.error(t("order.errors.cash_insufficient"));
		setBusy(true);
		try {
			const { queueCashSale } = await import("@/offline/checkout");
			const { items: payloadItems, ...base } = toCreateOrderPayload(
				cart,
				orderType,
				customerId,
			);
			const r = await queueCashSale({
				userId,
				clientOrderId,
				payload: {
					...base,
					items: payloadItems,
					paymentMethodId: cashMethod.id,
					cashReceived: Number(cash),
				},
				snapshot: { items: lines, expectedTotal: total },
			});
			if (!r.ok) return toast.error(t("offline.limit"));
			// Offline refetch is served from the cache that queueCashSale just lowered.
			void qc.invalidateQueries({ queryKey: ["products", "list"] });
			void r.persisted.then(
				(ok) => ok || toast.error(t("offline.not_persisted")),
			);
			setReceipt({ ref: r.entry.localRef, cash: Number(cash) });
		} catch {
			toast.error(t("offline.catalog_empty"));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(o) => {
				// The cart stays until the receipt is closed: it is the receipt's line list.
				if (!o && receipt) onQueued();
				onOpenChange(o);
			}}
		>
			<DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>{t("order.payment_dialog.title")}</DialogTitle>
					<DialogDescription>{t("offline.cash_only")}</DialogDescription>
				</DialogHeader>
				{receipt && (
					<p className="font-mono font-bold" data-offline-receipt={receipt.ref}>
						{receipt.ref} · {t("offline.unsynced")}
					</p>
				)}
				<ul className="space-y-1 text-sm">
					{lines.map((l) => (
						<li key={l.name} className="flex justify-between">
							<span>
								{l.quantity} × {l.name}
							</span>
							<span className="font-mono">
								{formatRupiah(l.price * l.quantity)}
							</span>
						</li>
					))}
				</ul>
				<p className="flex justify-between border-t pt-2 font-bold">
					<span>{t("order.total")}</span>
					<span className="font-mono">{formatRupiah(total)}</span>
				</p>
				{receipt ? (
					<p className="flex justify-between text-sm">
						<span>
							{t("order.success.received")}: {formatRupiah(receipt.cash)}
						</span>
						<span>
							{t("order.payment_dialog.change")}:{" "}
							{formatRupiah(receipt.cash - total)}
						</span>
					</p>
				) : (
					<>
						<Input
							aria-label={t("order.payment_dialog.cash_received")}
							inputMode="numeric"
							value={cash ? formatNumber(Number(cash)) : ""}
							onChange={(e) => setCash(e.target.value.replace(/\D/g, ""))}
							className="h-12 text-center font-mono text-xl font-bold"
							placeholder={t("order.payment_dialog.enter_amount")}
						/>
					</>
				)}
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						className="h-11"
						onClick={() => {
							if (receipt) onQueued();
							onOpenChange(false);
						}}
					>
						{t(
							receipt
								? "order.payment_dialog.close"
								: "order.payment_dialog.cancel",
						)}
					</Button>
					{!receipt && (
						<Button
							type="button"
							className="h-11"
							disabled={!cash || busy}
							onClick={submit}
						>
							{t("order.payment_dialog.pay")}
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
