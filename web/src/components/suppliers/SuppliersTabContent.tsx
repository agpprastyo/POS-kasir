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
	useCreateSupplierMutation,
	useDeleteSupplierMutation,
	useSuppliersQuery,
} from "@/lib/api/query/suppliers";

export function SuppliersTabContent() {
	const { t } = useTranslation();
	const listQuery = useSuppliersQuery();
	const createMutation = useCreateSupplierMutation();
	const deleteMutation = useDeleteSupplierMutation();

	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [phone, setPhone] = useState("");
	const [email, setEmail] = useState("");
	const [address, setAddress] = useState("");

	const rows = listQuery.data ?? [];

	const handleCreate = async () => {
		const trimmedName = name.trim();
		if (!trimmedName) return;
		await createMutation.mutateAsync({
			name: trimmedName,
			phone: phone.trim() || undefined,
			email: email.trim() || undefined,
			address: address.trim() || undefined,
		});
		setOpen(false);
		setName("");
		setPhone("");
		setEmail("");
		setAddress("");
	};

	return (
		<div className="flex flex-col gap-4">
			{createMutation.isAllowed && (
				<div className="flex justify-end">
					<Button className="h-11 rounded-none" onClick={() => setOpen(true)}>
						<Plus className="mr-2 h-4 w-4" />
						{t("suppliers.add_button")}
					</Button>
				</div>
			)}

			{/* Mobile card view (< md) */}
			<div className="flex flex-col gap-2 md:hidden">
				{rows.length === 0 ? (
					<div className="rounded-none border border-hairline bg-card px-4 py-8 text-center text-sm text-muted-foreground">
						{t("suppliers.empty")}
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
								<div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
									{row.phone && (
										<span className="font-mono tabular-nums">{row.phone}</span>
									)}
									{row.email && <span className="truncate">{row.email}</span>}
								</div>
							</div>
							{deleteMutation.isAllowed && (
								<Button
									size="icon"
									variant="ghost"
									className="size-11 shrink-0 rounded-none"
									disabled={deleteMutation.isPending}
									aria-label={t("suppliers.delete")}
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
							<TableHead>{t("suppliers.table.name")}</TableHead>
							<TableHead>{t("suppliers.table.phone")}</TableHead>
							<TableHead>{t("suppliers.table.email")}</TableHead>
							<TableHead>{t("suppliers.table.address")}</TableHead>
							<TableHead className="text-right">
								{t("suppliers.table.actions")}
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{rows.length === 0 ? (
							<TableRow>
								<TableCell
									colSpan={5}
									className="py-8 text-center text-muted-foreground"
								>
									{t("suppliers.empty")}
								</TableCell>
							</TableRow>
						) : (
							rows.map((row) => (
								<TableRow key={row.id}>
									<TableCell className="font-medium text-foreground">
										{row.name}
									</TableCell>
									<TableCell className="font-mono tabular-nums text-muted-foreground">
										{row.phone ?? "-"}
									</TableCell>
									<TableCell className="text-muted-foreground">
										{row.email ?? "-"}
									</TableCell>
									<TableCell className="text-muted-foreground">
										{row.address ?? "-"}
									</TableCell>
									<TableCell className="text-right">
										{deleteMutation.isAllowed && (
											<Button
												size="icon"
												variant="ghost"
												className="size-11 rounded-none"
												disabled={deleteMutation.isPending}
												aria-label={t("suppliers.delete")}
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
						<DialogTitle>{t("suppliers.create_title")}</DialogTitle>
					</DialogHeader>
					<div className="flex flex-col gap-3 py-2">
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="supplier-name">{t("suppliers.form.name")}</Label>
							<Input
								id="supplier-name"
								className="h-11 rounded-none"
								value={name}
								onChange={(e) => setName(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="supplier-phone">
								{t("suppliers.form.phone")}
							</Label>
							<Input
								id="supplier-phone"
								className="h-11 rounded-none font-mono tabular-nums"
								value={phone}
								onChange={(e) => setPhone(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="supplier-email">
								{t("suppliers.form.email")}
							</Label>
							<Input
								id="supplier-email"
								type="email"
								className="h-11 rounded-none"
								value={email}
								onChange={(e) => setEmail(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-1.5">
							<Label htmlFor="supplier-address">
								{t("suppliers.form.address")}
							</Label>
							<Input
								id="supplier-address"
								className="h-11 rounded-none"
								value={address}
								onChange={(e) => setAddress(e.target.value)}
							/>
						</div>
					</div>
					<DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
						<Button
							variant="outline"
							className="h-11 rounded-none"
							onClick={() => setOpen(false)}
						>
							{t("suppliers.cancel")}
						</Button>
						<Button
							className="h-11 rounded-none"
							disabled={createMutation.isPending}
							onClick={handleCreate}
						>
							{t("suppliers.save")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
