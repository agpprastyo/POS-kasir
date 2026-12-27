import {
	Banknote,
	CreditCard,
	Loader2,
	Pencil,
	Plus,
	QrCode,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
	parsePaymentMethodConfig,
	paymentKind,
	useCreatePaymentMethodMutation,
	usePaymentMethodsAdminQuery,
	usePaymentMethodsListQuery,
	useUpdatePaymentMethodMutation,
} from "@/lib/api/query/payment-methods";
import type { PaymentMethodResponse, PaymentMethodType } from "@/lib/api/types";
import { toast } from "@/lib/toast";

const TYPE_ICONS: Record<PaymentMethodType, typeof CreditCard> = {
	cash: Banknote,
	qris: QrCode,
	manual: CreditCard,
};

function typeLabel(t: (k: string) => string, type: PaymentMethodType) {
	if (type === "cash") return t("settings.payment_methods.type_cash");
	if (type === "qris") return t("settings.payment_methods.type_qris");
	return t("settings.payment_methods.type_manual");
}

function isMethodActive(method: PaymentMethodResponse) {
	return method.isActive ?? method.is_active ?? true;
}

export function PaymentMethodsCard() {
	const { t } = useTranslation();
	const adminQuery = usePaymentMethodsAdminQuery();
	const listQuery = usePaymentMethodsListQuery();
	const canManage = adminQuery.isAllowed;
	const paymentMethods = canManage ? adminQuery.data : listQuery.data;
	const isLoading = canManage ? adminQuery.isLoading : listQuery.isLoading;

	const updateMutation = useUpdatePaymentMethodMutation();
	const [dialogOpen, setDialogOpen] = useState(false);
	const [editing, setEditing] = useState<PaymentMethodResponse | null>(null);
	const [togglingId, setTogglingId] = useState<number | null>(null);

	const openCreate = () => {
		setEditing(null);
		setDialogOpen(true);
	};

	const openEdit = (method: PaymentMethodResponse) => {
		setEditing(method);
		setDialogOpen(true);
	};

	const handleToggle = async (
		method: PaymentMethodResponse,
		nextActive: boolean,
	) => {
		if (!method.id) return;
		setTogglingId(method.id);
		try {
			await updateMutation.mutateAsync({
				id: method.id,
				data: { isActive: nextActive },
			});
			toast.success(t("settings.payment_methods.update_success"));
		} catch {
			toast.error(t("settings.payment_methods.save_error"));
		} finally {
			setTogglingId(null);
		}
	};

	return (
		<Card>
			<CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
				<div className="space-y-1.5">
					<CardTitle>{t("settings.payment_methods.title")}</CardTitle>
					<CardDescription>
						{t("settings.payment_methods.description")}
					</CardDescription>
				</div>
				{canManage && (
					<Button
						type="button"
						className="h-11 shrink-0"
						onClick={openCreate}
						data-testid="payment-method-add-btn"
					>
						<Plus className="mr-2 h-4 w-4" />
						{t("settings.payment_methods.add")}
					</Button>
				)}
			</CardHeader>
			<CardContent>
				{isLoading ? (
					<div className="flex h-40 items-center justify-center">
						<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
					</div>
				) : paymentMethods && paymentMethods.length > 0 ? (
					<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
						{paymentMethods.map((method) => {
							const kind = paymentKind(method);
							const Icon = TYPE_ICONS[kind];
							const active = isMethodActive(method);
							const cfg = parsePaymentMethodConfig(method.config);
							return (
								<div
									key={method.id}
									className={`flex flex-col justify-between gap-3 rounded-sharp border p-4 ${
										active ? "bg-card" : "bg-muted/30 opacity-75"
									}`}
								>
									<div className="flex items-start justify-between gap-3">
										<div className="flex min-w-0 items-center gap-3">
											<div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sharp bg-primary/10">
												<Icon className="h-5 w-5 text-primary" />
											</div>
											<div className="min-w-0">
												<p className="truncate font-semibold">{method.name}</p>
												<div className="mt-1 flex flex-wrap items-center gap-1.5">
													<Badge variant="outline" className="text-xs">
														{typeLabel(t, kind)}
													</Badge>
													<span className="font-mono text-xs text-muted-foreground">
														{t("settings.payment_methods.sort_order", {
															order: method.sortOrder ?? 0,
														})}
													</span>
													{!active && (
														<Badge variant="secondary" className="text-xs">
															{t("settings.payment_methods.inactive")}
														</Badge>
													)}
												</div>
											</div>
										</div>
										{canManage && (
											<Switch
												checked={active}
												disabled={togglingId === method.id}
												aria-label={t("settings.payment_methods.toggle_label", {
													name: method.name,
												})}
												onCheckedChange={(checked) =>
													handleToggle(method, checked)
												}
											/>
										)}
									</div>
									{cfg.instructions && (
										<p className="line-clamp-2 text-xs text-muted-foreground">
											{cfg.instructions}
										</p>
									)}
									{canManage && (
										<div className="flex justify-end border-t border-border pt-3">
											<Button
												type="button"
												variant="outline"
												size="sm"
												className="h-11"
												onClick={() => openEdit(method)}
											>
												<Pencil className="mr-2 h-3.5 w-3.5" />
												{t("settings.payment_methods.edit")}
											</Button>
										</div>
									)}
								</div>
							);
						})}
					</div>
				) : (
					<div className="flex h-20 items-center justify-center rounded-sharp border border-dashed text-muted-foreground">
						{t("settings.payment_methods.empty")}
					</div>
				)}
			</CardContent>

			{canManage && (
				<PaymentMethodFormDialog
					open={dialogOpen}
					onOpenChange={setDialogOpen}
					method={editing}
				/>
			)}
		</Card>
	);
}

interface FormDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	method: PaymentMethodResponse | null;
}

function PaymentMethodFormDialog({
	open,
	onOpenChange,
	method,
}: FormDialogProps) {
	const { t } = useTranslation();
	const createMutation = useCreatePaymentMethodMutation();
	const updateMutation = useUpdatePaymentMethodMutation();
	const isPending = createMutation.isPending || updateMutation.isPending;

	const initialCfg = parsePaymentMethodConfig(method?.config);
	const [name, setName] = useState(method?.name ?? "");
	const [type, setType] = useState<PaymentMethodType>(
		method ? paymentKind(method) : "manual",
	);
	const [sortOrder, setSortOrder] = useState(String(method?.sortOrder ?? 0));
	const [isActive, setIsActive] = useState(
		method ? isMethodActive(method) : true,
	);
	const [instructions, setInstructions] = useState(
		initialCfg.instructions ?? "",
	);
	const [qrisImageUrl, setQrisImageUrl] = useState(
		initialCfg.qrisImageUrl ?? "",
	);

	// Reset local state whenever dialog opens for a different method.
	const [prevKey, setPrevKey] = useState<string>("");
	const key = `${open}-${method?.id ?? "new"}`;
	if (key !== prevKey) {
		setPrevKey(key);
		if (open) {
			const cfg = parsePaymentMethodConfig(method?.config);
			setName(method?.name ?? "");
			setType(method ? paymentKind(method) : "manual");
			setSortOrder(String(method?.sortOrder ?? 0));
			setIsActive(method ? isMethodActive(method) : true);
			setInstructions(cfg.instructions ?? "");
			setQrisImageUrl(cfg.qrisImageUrl ?? "");
		}
	}

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		const trimmedName = name.trim();
		if (!trimmedName) {
			toast.error(t("settings.payment_methods.error_name_required"));
			return;
		}
		const parsedOrder = Number.parseInt(sortOrder, 10);
		const safeOrder =
			Number.isFinite(parsedOrder) && parsedOrder >= 0
				? Math.min(parsedOrder, 1000)
				: 0;

		const configObj: { instructions?: string; qrisImageUrl?: string } = {};
		if (instructions.trim()) configObj.instructions = instructions.trim();
		if (type === "qris" && qrisImageUrl.trim()) {
			configObj.qrisImageUrl = qrisImageUrl.trim();
		}
		const config = Object.keys(configObj).length > 0 ? configObj : null;

		try {
			if (method?.id) {
				await updateMutation.mutateAsync({
					id: method.id,
					data: {
						name: trimmedName,
						type,
						sortOrder: safeOrder,
						isActive,
						config,
					},
				});
				toast.success(t("settings.payment_methods.update_success"));
			} else {
				await createMutation.mutateAsync({
					name: trimmedName,
					type,
					sortOrder: safeOrder,
					isActive,
					config,
				});
				toast.success(t("settings.payment_methods.create_success"));
			}
			onOpenChange(false);
		} catch {
			toast.error(t("settings.payment_methods.save_error"));
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>
						{method
							? t("settings.payment_methods.edit_title")
							: t("settings.payment_methods.create_title")}
					</DialogTitle>
					<DialogDescription>
						{t("settings.payment_methods.form_description")}
					</DialogDescription>
				</DialogHeader>
				<form onSubmit={handleSubmit} className="space-y-4">
					<div className="space-y-1.5">
						<label htmlFor="pm-name" className="text-sm font-medium">
							{t("settings.payment_methods.name_label")}
						</label>
						<Input
							id="pm-name"
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder={t("settings.payment_methods.name_placeholder")}
							maxLength={80}
							className="h-11"
						/>
					</div>

					<div className="grid grid-cols-2 gap-3">
						<div className="space-y-1.5">
							<label htmlFor="pm-type" className="text-sm font-medium">
								{t("settings.payment_methods.type_label")}
							</label>
							<Select
								value={type}
								onValueChange={(v) => setType(v as PaymentMethodType)}
							>
								<SelectTrigger id="pm-type" className="h-11 w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="cash">
										{t("settings.payment_methods.type_cash")}
									</SelectItem>
									<SelectItem value="qris">
										{t("settings.payment_methods.type_qris")}
									</SelectItem>
									<SelectItem value="manual">
										{t("settings.payment_methods.type_manual")}
									</SelectItem>
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-1.5">
							<label htmlFor="pm-order" className="text-sm font-medium">
								{t("settings.payment_methods.sort_order_label")}
							</label>
							<Input
								id="pm-order"
								type="number"
								min={0}
								max={1000}
								value={sortOrder}
								onChange={(e) => setSortOrder(e.target.value)}
								className="h-11 font-mono"
							/>
						</div>
					</div>

					{type === "qris" && (
						<div className="space-y-1.5">
							<label htmlFor="pm-qris-url" className="text-sm font-medium">
								{t("settings.payment_methods.qris_url_label")}
							</label>
							<Input
								id="pm-qris-url"
								type="url"
								value={qrisImageUrl}
								onChange={(e) => setQrisImageUrl(e.target.value)}
								placeholder={t("settings.payment_methods.qris_url_placeholder")}
								maxLength={500}
								className="h-11"
							/>
						</div>
					)}

					<div className="space-y-1.5">
						<label htmlFor="pm-instructions" className="text-sm font-medium">
							{t("settings.payment_methods.instructions_label")}
						</label>
						<Textarea
							id="pm-instructions"
							value={instructions}
							onChange={(e) => setInstructions(e.target.value)}
							placeholder={t(
								"settings.payment_methods.instructions_placeholder",
							)}
							maxLength={500}
							rows={3}
						/>
					</div>

					<div className="flex items-center justify-between rounded-sharp border border-border p-3">
						<span className="text-sm font-medium">
							{t("settings.payment_methods.active_label")}
						</span>
						<Switch checked={isActive} onCheckedChange={setIsActive} />
					</div>

					<DialogFooter className="gap-2">
						<Button
							type="button"
							variant="outline"
							className="h-11"
							onClick={() => onOpenChange(false)}
						>
							{t("settings.payment_methods.cancel")}
						</Button>
						<Button type="submit" className="h-11" disabled={isPending}>
							{isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
							{isPending
								? t("settings.payment_methods.saving")
								: t("settings.payment_methods.save")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
