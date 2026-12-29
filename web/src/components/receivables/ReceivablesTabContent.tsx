import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	type ReceivableRow,
	usePayReceivableMutation,
	useReceivablesAgingQuery,
	useReceivablesQuery,
} from "@/lib/api/query/receivables";
import { formatRupiah } from "@/lib/utils";

export function ReceivablesTabContent() {
	const { t } = useTranslation();
	const listQuery = useReceivablesQuery();
	const agingQuery = useReceivablesAgingQuery();
	const payMutation = usePayReceivableMutation();

	const [selected, setSelected] = useState<ReceivableRow | null>(null);
	const [amount, setAmount] = useState("");
	const [note, setNote] = useState("");

	const rows = listQuery.data ?? [];
	const aging = agingQuery.data;

	const openPay = (row: ReceivableRow) => {
		setSelected(row);
		setAmount(String(row.remainingAmount));
		setNote("");
	};

	const handlePay = async () => {
		if (!selected) return;
		const parsedAmount = Number(amount);
		if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return;
		await payMutation.mutateAsync({
			receivableId: selected.id,
			amount: Math.round(parsedAmount),
			note: note.trim() || undefined,
		});
		setSelected(null);
	};

	return (
		<div className="flex flex-col gap-4">
			{aging && (
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
					<div className="rounded-sm border bg-card p-3">
						<div className="text-xs text-muted-foreground">
							{t("receivables.aging.current")}
						</div>
						<div className="font-mono text-sm font-semibold">
							{formatRupiah(aging.current)}
						</div>
					</div>
					<div className="rounded-sm border bg-card p-3">
						<div className="text-xs text-muted-foreground">
							{t("receivables.aging.days_1_30")}
						</div>
						<div className="font-mono text-sm font-semibold">
							{formatRupiah(aging.days_1_30)}
						</div>
					</div>
					<div className="rounded-sm border bg-card p-3">
						<div className="text-xs text-muted-foreground">
							{t("receivables.aging.days_31_60")}
						</div>
						<div className="font-mono text-sm font-semibold">
							{formatRupiah(aging.days_31_60)}
						</div>
					</div>
					<div className="rounded-sm border bg-card p-3">
						<div className="text-xs text-muted-foreground">
							{t("receivables.aging.days_61_90")}
						</div>
						<div className="font-mono text-sm font-semibold">
							{formatRupiah(aging.days_61_90)}
						</div>
					</div>
					<div className="rounded-sm border bg-card p-3">
						<div className="text-xs text-muted-foreground">
							{t("receivables.aging.days_over_90")}
						</div>
						<div className="font-mono text-sm font-semibold">
							{formatRupiah(aging.days_over_90)}
						</div>
					</div>
				</div>
			)}

			<div className="rounded-sm border bg-card overflow-x-auto">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{t("receivables.table.customer")}</TableHead>
							<TableHead className="text-right">
								{t("receivables.table.total")}
							</TableHead>
							<TableHead className="text-right">
								{t("receivables.table.paid")}
							</TableHead>
							<TableHead className="text-right">
								{t("receivables.table.remaining")}
							</TableHead>
							<TableHead>{t("receivables.table.status")}</TableHead>
							<TableHead className="text-right">
								{t("receivables.table.actions")}
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.length === 0 ? (
							<TableRow>
								<TableCell
									colSpan={6}
									className="text-center text-muted-foreground py-8"
								>
									{t("receivables.empty")}
								</TableCell>
							</TableRow>
						) : (
							rows.map((row) => (
								<TableRow key={row.id}>
									<TableCell className="font-medium">
										{row.customerName}
									</TableCell>
									<TableCell className="text-right font-mono">
										{formatRupiah(row.totalAmount)}
									</TableCell>
									<TableCell className="text-right font-mono">
										{formatRupiah(row.paidAmount)}
									</TableCell>
									<TableCell className="text-right font-mono font-semibold">
										{formatRupiah(row.remainingAmount)}
									</TableCell>
									<TableCell>
										<Badge
											variant={
												row.status === "paid"
													? "secondary"
													: row.status === "partial"
														? "outline"
														: "destructive"
											}
										>
											{t(`receivables.status.${row.status}`)}
										</Badge>
									</TableCell>
									<TableCell className="text-right">
										{row.status !== "paid" && payMutation.isAllowed && (
											<Button
												size="sm"
												variant="outline"
												onClick={() => openPay(row)}
											>
												{t("receivables.pay_button")}
											</Button>
										)}
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</div>

			<Dialog
				open={selected !== null}
				onOpenChange={(open) => {
					if (!open) setSelected(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{t("receivables.pay_dialog_title")}</DialogTitle>
					</DialogHeader>
					<div className="flex flex-col gap-3 py-2">
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="receivable-pay-amount">
								{t("receivables.pay_amount")}
							</Label>
							<Input
								id="receivable-pay-amount"
								type="number"
								min={1}
								max={selected?.remainingAmount}
								value={amount}
								onChange={(e) => setAmount(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="receivable-pay-note">
								{t("receivables.pay_note")}
							</Label>
							<Input
								id="receivable-pay-note"
								value={note}
								onChange={(e) => setNote(e.target.value)}
							/>
						</div>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setSelected(null)}>
							{t("receivables.cancel")}
						</Button>
						<Button disabled={payMutation.isPending} onClick={handlePay}>
							{t("receivables.confirm_pay")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
