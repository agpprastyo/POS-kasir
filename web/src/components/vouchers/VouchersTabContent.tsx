import { Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useCategoriesListQuery } from "@/lib/api/query/categories";
import { useProductsListQuery } from "@/lib/api/query/products";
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
	const [description, setDescription] = useState("");
	const [discountType, setDiscountType] = useState<"percentage" | "fixed">(
		"fixed",
	);
	const [discountValue, setDiscountValue] = useState("");
	const [maxDiscountAmount, setMaxDiscountAmount] = useState("");
	const [minOrderAmount, setMinOrderAmount] = useState("");
	const [usageLimit, setUsageLimit] = useState("");
	const [perCustomerLimit, setPerCustomerLimit] = useState("");
	const [startDate, setStartDate] = useState("");
	const [endDate, setEndDate] = useState("");
	const [targetProductIds, setTargetProductIds] = useState<string[]>([]);
	const [targetCategoryIds, setTargetCategoryIds] = useState<string[]>([]);

	const { data: productsData } = useProductsListQuery({ limit: 100 });
	const { data: categoriesData } = useCategoriesListQuery();
	const products = productsData?.products ?? [];
	const categories = categoriesData ?? [];

	const rows = listQuery.data ?? [];

	const toPositiveInt = (raw: string): number | undefined => {
		const trimmed = raw.trim();
		if (!trimmed) return undefined;
		const num = Number(trimmed);
		return Number.isFinite(num) && num > 0 ? Math.round(num) : undefined;
	};

	const resetForm = () => {
		setCode("");
		setDescription("");
		setDiscountValue("");
		setMaxDiscountAmount("");
		setMinOrderAmount("");
		setUsageLimit("");
		setPerCustomerLimit("");
		setStartDate("");
		setEndDate("");
		setTargetProductIds([]);
		setTargetCategoryIds([]);
	};

	const handleCreate = async () => {
		const trimmedCode = code.trim().toUpperCase();
		const value = Number(discountValue);
		if (!trimmedCode || !Number.isFinite(value) || value <= 0) return;
		await createMutation.mutateAsync({
			code: trimmedCode,
			description: description.trim() || undefined,
			discountType,
			discountValue: Math.round(value),
			maxDiscountAmount:
				discountType === "percentage"
					? toPositiveInt(maxDiscountAmount)
					: undefined,
			minOrderAmount: toPositiveInt(minOrderAmount),
			usageLimit: toPositiveInt(usageLimit),
			perCustomerLimit: toPositiveInt(perCustomerLimit),
			targetProductIds:
				targetProductIds.length > 0
					? JSON.stringify(targetProductIds)
					: undefined,
			targetCategoryIds:
				targetCategoryIds.length > 0
					? JSON.stringify(targetCategoryIds)
					: undefined,
			startDate: startDate || undefined,
			endDate: endDate || undefined,
		});
		setOpen(false);
		resetForm();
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
									<TableCell>
										<div className="font-mono font-semibold">{row.code}</div>
										{row.description && (
											<div className="text-xs text-muted-foreground">
												{row.description}
											</div>
										)}
									</TableCell>
									<TableCell>
										<div className="font-mono tabular-nums">
											{row.discountType === "percentage"
												? `${row.discountValue}%`
												: formatRupiah(row.discountValue)}
										</div>
										{(row.maxDiscountAmount || row.minOrderAmount > 0) && (
											<div className="text-xs text-muted-foreground font-mono tabular-nums">
												{row.maxDiscountAmount
													? `Maks: ${formatRupiah(row.maxDiscountAmount)}`
													: null}
												{row.maxDiscountAmount && row.minOrderAmount > 0
													? " · "
													: null}
												{row.minOrderAmount > 0
													? `Min: ${formatRupiah(row.minOrderAmount)}`
													: null}
											</div>
										)}
									</TableCell>
									<TableCell className="text-right font-mono tabular-nums">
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
					<div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto py-2 pr-1">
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
							<Label htmlFor="voucher-desc">Deskripsi</Label>
							<Input
								id="voucher-desc"
								value={description}
								onChange={(e) => setDescription(e.target.value)}
								placeholder="Keterangan singkat voucher"
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="voucher-type">{t("vouchers.form.type")}</Label>
							<select
								id="voucher-type"
								className="h-11 rounded-sharp border bg-background px-3 text-sm"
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
							<Label htmlFor="voucher-value">
								{t("vouchers.form.value")} (
								{discountType === "percentage" ? "%" : "Rp"})
							</Label>
							<Input
								id="voucher-value"
								type="number"
								inputMode="numeric"
								min={1}
								placeholder="0"
								className="font-mono tabular-nums"
								value={discountValue}
								onChange={(e) => setDiscountValue(e.target.value)}
							/>
						</div>
						{discountType === "percentage" && (
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="voucher-max-discount">
									Maksimal Diskon (Rp)
								</Label>
								<Input
									id="voucher-max-discount"
									type="number"
									inputMode="numeric"
									min={1}
									placeholder="0"
									className="font-mono tabular-nums"
									value={maxDiscountAmount}
									onChange={(e) => setMaxDiscountAmount(e.target.value)}
								/>
							</div>
						)}
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="voucher-min-order">Minimal Pesanan (Rp)</Label>
							<Input
								id="voucher-min-order"
								type="number"
								inputMode="numeric"
								min={1}
								placeholder="0"
								className="font-mono tabular-nums"
								value={minOrderAmount}
								onChange={(e) => setMinOrderAmount(e.target.value)}
							/>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="voucher-limit">
									{t("vouchers.form.usage_limit")}
								</Label>
								<Input
									id="voucher-limit"
									type="number"
									inputMode="numeric"
									min={1}
									placeholder="0"
									className="font-mono tabular-nums"
									value={usageLimit}
									onChange={(e) => setUsageLimit(e.target.value)}
								/>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="voucher-per-customer">Batas / Pelanggan</Label>
								<Input
									id="voucher-per-customer"
									type="number"
									inputMode="numeric"
									min={1}
									placeholder="0"
									className="font-mono tabular-nums"
									value={perCustomerLimit}
									onChange={(e) => setPerCustomerLimit(e.target.value)}
								/>
							</div>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="voucher-start">Mulai</Label>
								<Input
									id="voucher-start"
									type="date"
									value={startDate}
									onChange={(e) => setStartDate(e.target.value)}
								/>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="voucher-end">Berakhir</Label>
								<Input
									id="voucher-end"
									type="date"
									value={endDate}
									onChange={(e) => setEndDate(e.target.value)}
								/>
							</div>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label>Produk Target ({targetProductIds.length})</Label>
							<div className="max-h-28 space-y-1 overflow-y-auto border border-hairline bg-card p-2">
								{products.length === 0 ? (
									<p className="text-xs text-muted-foreground">
										Belum ada produk.
									</p>
								) : (
									products.map((product) => {
										const id = String(product.id);
										const inputId = `voucher-target-product-${id}`;
										const checked = targetProductIds.includes(id);
										return (
											<label
												key={id}
												htmlFor={inputId}
												className="flex min-h-8 cursor-pointer items-center gap-2 px-1 text-xs"
											>
												<Checkbox
													id={inputId}
													checked={checked}
													onCheckedChange={() =>
														setTargetProductIds((prev) =>
															prev.includes(id)
																? prev.filter((x) => x !== id)
																: [...prev, id],
														)
													}
												/>
												<span className="truncate">{product.name}</span>
											</label>
										);
									})
								)}
							</div>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label>Kategori Target ({targetCategoryIds.length})</Label>
							<div className="max-h-28 space-y-1 overflow-y-auto border border-hairline bg-card p-2">
								{categories.length === 0 ? (
									<p className="text-xs text-muted-foreground">
										Belum ada kategori.
									</p>
								) : (
									categories.map((category) => {
										const id = String(category.id);
										const inputId = `voucher-target-category-${id}`;
										const checked = targetCategoryIds.includes(id);
										return (
											<label
												key={id}
												htmlFor={inputId}
												className="flex min-h-8 cursor-pointer items-center gap-2 px-1 text-xs"
											>
												<Checkbox
													id={inputId}
													checked={checked}
													onCheckedChange={() =>
														setTargetCategoryIds((prev) =>
															prev.includes(id)
																? prev.filter((x) => x !== id)
																: [...prev, id],
														)
													}
												/>
												<span className="truncate">{category.name}</span>
											</label>
										);
									})
								)}
							</div>
						</div>
					</div>
					<DialogFooter className="grid grid-cols-2 gap-2 sm:grid-cols-2">
						<Button
							variant="outline"
							className="h-11 w-full"
							onClick={() => setOpen(false)}
						>
							{t("vouchers.cancel")}
						</Button>
						<Button
							className="h-11 w-full"
							disabled={createMutation.isPending}
							onClick={handleCreate}
						>
							{t("vouchers.save")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
