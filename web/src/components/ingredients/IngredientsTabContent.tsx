import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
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
	useCreateIngredientMutation,
	useDeleteIngredientMutation,
	useIngredientsQuery,
} from "@/lib/api/query/ingredients";
import { formatNumber, formatRupiah } from "@/lib/utils";

export function IngredientsTabContent() {
	const { t } = useTranslation();
	const listQuery = useIngredientsQuery();
	const createMutation = useCreateIngredientMutation();
	const deleteMutation = useDeleteIngredientMutation();

	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [unit, setUnit] = useState("gram");
	const [stock, setStock] = useState("");
	const [costPerUnit, setCostPerUnit] = useState("");
	const [minStock, setMinStock] = useState("");

	const rows = listQuery.data ?? [];

	const handleCreate = async () => {
		const trimmedName = name.trim();
		const trimmedUnit = unit.trim();
		if (!trimmedName || !trimmedUnit) return;
		const stockNum = stock.trim() ? Number(stock) : 0;
		const costNum = costPerUnit.trim() ? Number(costPerUnit) : 0;
		const minNum = minStock.trim() ? Number(minStock) : 0;
		if (
			!Number.isFinite(stockNum) ||
			stockNum < 0 ||
			!Number.isFinite(costNum) ||
			costNum < 0 ||
			!Number.isFinite(minNum) ||
			minNum < 0
		) {
			return;
		}
		await createMutation.mutateAsync({
			name: trimmedName,
			unit: trimmedUnit,
			stock: stockNum,
			costPerUnit: Math.round(costNum),
			minStock: minNum,
		});
		setOpen(false);
		setName("");
		setUnit("gram");
		setStock("");
		setCostPerUnit("");
		setMinStock("");
	};

	return (
		<div className="flex flex-col gap-4">
			{createMutation.isAllowed && (
				<div className="flex justify-end">
					<Button className="h-11 rounded-none" onClick={() => setOpen(true)}>
						<Plus className="mr-2 h-4 w-4" />
						{t("ingredients.add_button")}
					</Button>
				</div>
			)}

			{/* Mobile card view (< md) */}
			<div className="flex flex-col gap-2 md:hidden">
				{rows.length === 0 ? (
					<div className="rounded-none border border-hairline bg-card px-4 py-8 text-center text-sm text-muted-foreground">
						{t("ingredients.empty")}
					</div>
				) : (
					rows.map((row) => (
						<div
							key={row.id}
							className="flex items-center justify-between gap-3 rounded-none border border-hairline bg-card p-3"
						>
							<div className="min-w-0 flex-1">
								<div className="truncate font-medium text-foreground">
									{row.name}
								</div>
								<div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground font-mono tabular-nums">
									<span>
										{formatNumber(row.stock)} {row.unit}
									</span>
									<span>{formatRupiah(row.costPerUnit)}</span>
								</div>
							</div>
							{deleteMutation.isAllowed && (
								<Button
									size="icon"
									variant="ghost"
									className="size-11 shrink-0 rounded-none"
									disabled={deleteMutation.isPending}
									aria-label={t("ingredients.delete")}
									onClick={() => deleteMutation.mutate(row.id)}
								>
									<Trash2 className="h-4 w-4" />
								</Button>
							)}
						</div>
					))
				)}
			</div>

			{/* Desktop table view (md+) */}
			<div className="hidden rounded-none border border-hairline bg-card md:block">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{t("ingredients.table.name")}</TableHead>
							<TableHead>{t("ingredients.table.unit")}</TableHead>
							<TableHead className="text-right">
								{t("ingredients.table.stock")}
							</TableHead>
							<TableHead className="text-right">
								{t("ingredients.table.cost")}
							</TableHead>
							<TableHead className="text-right">
								{t("ingredients.table.min_stock")}
							</TableHead>
							<TableHead className="text-right">
								{t("ingredients.table.actions")}
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.length === 0 ? (
							<TableRow>
								<TableCell
									colSpan={6}
									className="py-8 text-center text-muted-foreground"
								>
									{t("ingredients.empty")}
								</TableCell>
							</TableRow>
						) : (
							rows.map((row) => (
								<TableRow key={row.id}>
									<TableCell className="font-medium text-foreground">
										{row.name}
									</TableCell>
									<TableCell className="text-muted-foreground">
										{row.unit}
									</TableCell>
									<TableCell className="text-right font-mono tabular-nums">
										{formatNumber(row.stock)}
									</TableCell>
									<TableCell className="text-right font-mono tabular-nums">
										{formatRupiah(row.costPerUnit)}
									</TableCell>
									<TableCell className="text-right font-mono tabular-nums">
										{formatNumber(row.minStock)}
									</TableCell>
									<TableCell className="text-right">
										{deleteMutation.isAllowed && (
											<Button
												size="icon"
												variant="ghost"
												className="size-11 rounded-none"
												disabled={deleteMutation.isPending}
												aria-label={t("ingredients.delete")}
												onClick={() => deleteMutation.mutate(row.id)}
											>
												<Trash2 className="h-4 w-4" />
											</Button>
										)}
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</div>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="rounded-none">
					<DialogHeader>
						<DialogTitle>{t("ingredients.create_title")}</DialogTitle>
					</DialogHeader>
					<div className="flex flex-col gap-3 py-2">
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="ingredient-name">
								{t("ingredients.form.name")}
							</Label>
							<Input
								id="ingredient-name"
								className="h-11 rounded-none"
								value={name}
								onChange={(e) => setName(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="ingredient-unit">
								{t("ingredients.form.unit")}
							</Label>
							<Input
								id="ingredient-unit"
								className="h-11 rounded-none"
								value={unit}
								onChange={(e) => setUnit(e.target.value)}
							/>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="ingredient-stock">
									{t("ingredients.form.stock")}
								</Label>
								<Input
									id="ingredient-stock"
									type="number"
									inputMode="decimal"
									min={0}
									className="h-11 rounded-none font-mono tabular-nums"
									value={stock}
									onChange={(e) => setStock(e.target.value)}
								/>
							</div>
							<div className="flex flex-col gap-1.5">
								<Label htmlFor="ingredient-min-stock">
									{t("ingredients.form.min_stock")}
								</Label>
								<Input
									id="ingredient-min-stock"
									type="number"
									inputMode="decimal"
									min={0}
									className="h-11 rounded-none font-mono tabular-nums"
									value={minStock}
									onChange={(e) => setMinStock(e.target.value)}
								/>
							</div>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="ingredient-cost">
								{t("ingredients.form.cost")}
							</Label>
							<Input
								id="ingredient-cost"
								type="number"
								inputMode="numeric"
								min={0}
								className="h-11 rounded-none font-mono tabular-nums"
								value={costPerUnit}
								onChange={(e) => setCostPerUnit(e.target.value)}
							/>
						</div>
					</div>
					<DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
						<Button
							variant="outline"
							className="h-11 rounded-none"
							onClick={() => setOpen(false)}
						>
							{t("ingredients.cancel")}
						</Button>
						<Button
							className="h-11 rounded-none"
							disabled={createMutation.isPending}
							onClick={handleCreate}
						>
							{t("ingredients.save")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
