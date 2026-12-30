import { Plus } from "lucide-react";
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
	useCreateVoucherMutation,
	useVouchersQuery,
} from "@/lib/api/query/vouchers";
import { formatRupiah } from "@/lib/utils";

interface VouchersTabContentProps {
	createOpen?: boolean;
	onCreateOpenChange?: (open: boolean) => void;
}

export function VouchersTabContent({
	createOpen,
	onCreateOpenChange,
}: VouchersTabContentProps = {}) {
	const { t } = useTranslation();
	const listQuery = useVouchersQuery();
	const createMutation = useCreateVoucherMutation();

	const [internalOpen, setInternalOpen] = useState(false);
	const isControlled =
		createOpen !== undefined && onCreateOpenChange !== undefined;
	const open = isControlled ? createOpen : internalOpen;
	const setOpen = isControlled ? onCreateOpenChange : setInternalOpen;
	const [code, setCode] = useState("");
	const [discountType, setDiscountType] = useState<"percentage" | "fixed">(
		"fixed",
	);
	const [discountValue, setDiscountValue] = useState("");
	const [usageLimit, setUsageLimit] = useState("");

	const rows = listQuery.data ?? [];

	const handleCreate = async () => {
		const trimmedCode = code.trim().toUpperCase();
		const value = Number(discountValue);
		if (!trimmedCode || !Number.isFinite(value) || value <= 0) return;
		const limitNum = usageLimit.trim() ? Number(usageLimit) : undefined;
		await createMutation.mutateAsync({
			code: trimmedCode,
			discountType,
			discountValue: Math.round(value),
			usageLimit:
				limitNum && Number.isFinite(limitNum) && limitNum > 0
					? Math.round(limitNum)
					: undefined,
		});
		setOpen(false);
		setCode("");
		setDiscountValue("");
		setUsageLimit("");
	};

	return (
		<div className="flex flex-col gap-4">
			{!isControlled && createMutation.isAllowed && (
				<div className="flex justify-end">
					<Button onClick={() => setOpen(true)}>
						<Plus className="mr-2 h-4 w-4" />
						{t("vouchers.add_button")}
					</Button>
				</div>
			)}

			<div className="rounded-sm border bg-card overflow-x-auto">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{t("vouchers.table.code")}</TableHead>
							<TableHead>{t("vouchers.table.discount")}</TableHead>
							<TableHead className="text-right">
								{t("vouchers.table.usage")}
							</TableHead>
							<TableHead>{t("vouchers.table.status")}</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.length === 0 ? (
							<TableRow>
								<TableCell
									colSpan={4}
									className="text-center text-muted-foreground py-8"
								>
									{t("vouchers.empty")}
								</TableCell>
							</TableRow>
						) : (
							rows.map((row) => (
								<TableRow key={row.id}>
									<TableCell className="font-mono font-semibold">
										{row.code}
									</TableCell>
									<TableCell className="font-mono">
										{row.discountType === "percentage"
											? `${row.discountValue}%`
											: formatRupiah(row.discountValue)}
									</TableCell>
									<TableCell className="text-right font-mono">
										{row.usageLimit !== null
											? `${row.usedCount} / ${row.usageLimit}`
											: `${row.usedCount}`}
									</TableCell>
									<TableCell>
										<Badge variant={row.isActive ? "secondary" : "outline"}>
											{row.isActive
												? t("vouchers.status.active")
												: t("vouchers.status.inactive")}
										</Badge>
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{t("vouchers.create_title")}</DialogTitle>
					</DialogHeader>
					<div className="flex flex-col gap-3 py-2">
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="voucher-code">{t("vouchers.form.code")}</Label>
							<Input
								id="voucher-code"
								value={code}
								onChange={(e) => setCode(e.target.value.toUpperCase())}
								placeholder="HEMAT10"
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="voucher-type">{t("vouchers.form.type")}</Label>
							<select
								id="voucher-type"
								className="h-10 rounded-sm border bg-background px-3 text-sm"
								value={discountType}
								onChange={(e) =>
									setDiscountType(
										e.target.value === "percentage" ? "percentage" : "fixed",
									)
								}
							>
								<option value="fixed">{t("vouchers.form.type_fixed")}</option>
								<option value="percentage">
									{t("vouchers.form.type_percentage")}
								</option>
							</select>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="voucher-value">{t("vouchers.form.value")}</Label>
							<Input
								id="voucher-value"
								type="number"
								min={1}
								value={discountValue}
								onChange={(e) => setDiscountValue(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="voucher-limit">
								{t("vouchers.form.usage_limit")}
							</Label>
							<Input
								id="voucher-limit"
								type="number"
								min={1}
								value={usageLimit}
								onChange={(e) => setUsageLimit(e.target.value)}
							/>
						</div>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setOpen(false)}>
							{t("vouchers.cancel")}
						</Button>
						<Button disabled={createMutation.isPending} onClick={handleCreate}>
							{t("vouchers.save")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
