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
	useCreateCustomerGroupMutation,
	useCustomerGroupsQuery,
	useDeleteCustomerGroupMutation,
} from "@/lib/api/query/customerGroups";
import { formatRupiah } from "@/lib/utils";

interface CustomerGroupsTabContentProps {
	createOpen?: boolean;
	onCreateOpenChange?: (open: boolean) => void;
}

export function CustomerGroupsTabContent({
	createOpen,
	onCreateOpenChange,
}: CustomerGroupsTabContentProps = {}) {
	const { t } = useTranslation();
	const listQuery = useCustomerGroupsQuery();
	const createMutation = useCreateCustomerGroupMutation();
	const deleteMutation = useDeleteCustomerGroupMutation();

	const [internalOpen, setInternalOpen] = useState(false);
	const isControlled =
		createOpen !== undefined && onCreateOpenChange !== undefined;
	const open = isControlled ? createOpen : internalOpen;
	const setOpen = isControlled ? onCreateOpenChange : setInternalOpen;
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [discountType, setDiscountType] = useState<"percentage" | "fixed">(
		"percentage",
	);
	const [discountValue, setDiscountValue] = useState("");

	const rows = listQuery.data ?? [];

	const handleCreate = async () => {
		const trimmedName = name.trim();
		const value = Number(discountValue);
		if (!trimmedName || !Number.isFinite(value) || value < 0) return;
		await createMutation.mutateAsync({
			name: trimmedName,
			description: description.trim() || undefined,
			discountType,
			discountValue: Math.round(value),
		});
		setOpen(false);
		setName("");
		setDescription("");
		setDiscountValue("");
	};

	return (
		<div className="flex flex-col gap-4">
			{!isControlled && createMutation.isAllowed && (
				<div className="flex justify-end">
					<Button onClick={() => setOpen(true)}>
						<Plus className="mr-2 h-4 w-4" />
						{t("customer_groups.add_button")}
					</Button>
				</div>
			)}

			<div className="rounded-sm border bg-card overflow-x-auto">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{t("customer_groups.table.name")}</TableHead>
							<TableHead>{t("customer_groups.table.description")}</TableHead>
							<TableHead className="text-right">
								{t("customer_groups.table.discount")}
							</TableHead>
							<TableHead className="text-right">
								{t("customer_groups.table.actions")}
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.length === 0 ? (
							<TableRow>
								<TableCell
									colSpan={4}
									className="text-center text-muted-foreground py-8"
								>
									{t("customer_groups.empty")}
								</TableCell>
							</TableRow>
						) : (
							rows.map((row) => (
								<TableRow key={row.id}>
									<TableCell className="font-medium">{row.name}</TableCell>
									<TableCell className="text-muted-foreground">
										{row.description ?? "-"}
									</TableCell>
									<TableCell className="text-right font-mono">
										{row.discountType === "percentage"
											? `${row.discountValue}%`
											: formatRupiah(row.discountValue)}
									</TableCell>
									<TableCell className="text-right">
										{deleteMutation.isAllowed && (
											<Button
												size="icon"
												variant="ghost"
												disabled={deleteMutation.isPending}
												aria-label={t("customer_groups.delete")}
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
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{t("customer_groups.create_title")}</DialogTitle>
					</DialogHeader>
					<div className="flex flex-col gap-3 py-2">
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="group-name">
								{t("customer_groups.form.name")}
							</Label>
							<Input
								id="group-name"
								value={name}
								onChange={(e) => setName(e.target.value)}
								placeholder="Reseller"
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="group-desc">
								{t("customer_groups.form.description")}
							</Label>
							<Input
								id="group-desc"
								value={description}
								onChange={(e) => setDescription(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="group-type">
								{t("customer_groups.form.type")}
							</Label>
							<select
								id="group-type"
								className="h-10 rounded-sm border bg-background px-3 text-sm"
								value={discountType}
								onChange={(e) =>
									setDiscountType(
										e.target.value === "fixed" ? "fixed" : "percentage",
									)
								}
							>
								<option value="percentage">
									{t("customer_groups.form.type_percentage")}
								</option>
								<option value="fixed">
									{t("customer_groups.form.type_fixed")}
								</option>
							</select>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="group-value">
								{t("customer_groups.form.value")}
							</Label>
							<Input
								id="group-value"
								type="number"
								min={0}
								value={discountValue}
								onChange={(e) => setDiscountValue(e.target.value)}
							/>
						</div>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setOpen(false)}>
							{t("customer_groups.cancel")}
						</Button>
						<Button disabled={createMutation.isPending} onClick={handleCreate}>
							{t("customer_groups.save")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
