import { Loader2, Receipt } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
	useBrandingSettingsQuery,
	useUpdateBrandingSettingsMutation,
} from "@/lib/api/query/settings";
import { toast } from "@/lib/toast";

export function ReceiptSettingsCard() {
	const { t } = useTranslation();
	const { data: settings, isLoading } = useBrandingSettingsQuery();
	const updateMutation = useUpdateBrandingSettingsMutation();
	const canEdit = updateMutation.isAllowed;

	const [storeName, setStoreName] = useState("");
	const [storeAddress, setStoreAddress] = useState("");
	const [storePhone, setStorePhone] = useState("");
	const [receiptHeader, setReceiptHeader] = useState("");
	const [receiptFooter, setReceiptFooter] = useState("");
	const [showLogo, setShowLogo] = useState(true);
	const [showCashier, setShowCashier] = useState(true);
	const [showOrderNumber, setShowOrderNumber] = useState(true);

	useEffect(() => {
		if (!settings) return;
		setStoreName(settings.storeName ?? "");
		setStoreAddress(settings.storeAddress ?? "");
		setStorePhone(settings.storePhone ?? "");
		setReceiptHeader(settings.receiptHeader ?? "");
		setReceiptFooter(settings.receiptFooter ?? "");
		setShowLogo(settings.showLogo ?? true);
		setShowCashier(settings.showCashier ?? true);
		setShowOrderNumber(settings.showOrderNumber ?? true);
	}, [settings]);

	const handleSave = () => {
		updateMutation.mutate(
			{
				...settings,
				storeName,
				storeAddress,
				storePhone,
				receiptHeader,
				receiptFooter,
				showLogo,
				showCashier,
				showOrderNumber,
			},
			{
				onSuccess: () => toast.success(t("settings.receipt.save_success")),
				onError: () => toast.error(t("settings.receipt.save_error")),
			},
		);
	};

	if (isLoading) {
		return (
			<div className="flex justify-center p-8">
				<Loader2 className="h-6 w-6 animate-spin" />
			</div>
		);
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle className="flex items-center gap-2">
					<Receipt className="h-5 w-5" />
					{t("settings.receipt.title")}
				</CardTitle>
				<CardDescription>{t("settings.receipt.description")}</CardDescription>
			</CardHeader>
			<CardContent className="grid gap-6 md:grid-cols-2">
				<div className="space-y-4">
					<div className="space-y-1.5">
						<Label htmlFor="receipt-store-name">
							{t("settings.receipt.store_name")}
						</Label>
						<Input
							id="receipt-store-name"
							value={storeName}
							onChange={(e) => setStoreName(e.target.value)}
							disabled={!canEdit}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="receipt-store-address">
							{t("settings.receipt.store_address")}
						</Label>
						<Input
							id="receipt-store-address"
							value={storeAddress}
							onChange={(e) => setStoreAddress(e.target.value)}
							disabled={!canEdit}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="receipt-store-phone">
							{t("settings.receipt.store_phone")}
						</Label>
						<Input
							id="receipt-store-phone"
							value={storePhone}
							onChange={(e) => setStorePhone(e.target.value)}
							disabled={!canEdit}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="receipt-header">
							{t("settings.receipt.header")}
						</Label>
						<Input
							id="receipt-header"
							value={receiptHeader}
							onChange={(e) => setReceiptHeader(e.target.value)}
							disabled={!canEdit}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="receipt-footer">
							{t("settings.receipt.footer")}
						</Label>
						<Input
							id="receipt-footer"
							value={receiptFooter}
							onChange={(e) => setReceiptFooter(e.target.value)}
							disabled={!canEdit}
						/>
					</div>
					<div className="space-y-3 pt-1">
						<div className="flex items-center justify-between">
							<Label htmlFor="receipt-show-logo">
								{t("settings.receipt.show_logo")}
							</Label>
							<Switch
								id="receipt-show-logo"
								checked={showLogo}
								onCheckedChange={setShowLogo}
								disabled={!canEdit}
							/>
						</div>
						<div className="flex items-center justify-between">
							<Label htmlFor="receipt-show-cashier">
								{t("settings.receipt.show_cashier")}
							</Label>
							<Switch
								id="receipt-show-cashier"
								checked={showCashier}
								onCheckedChange={setShowCashier}
								disabled={!canEdit}
							/>
						</div>
						<div className="flex items-center justify-between">
							<Label htmlFor="receipt-show-order-number">
								{t("settings.receipt.show_order_number")}
							</Label>
							<Switch
								id="receipt-show-order-number"
								checked={showOrderNumber}
								onCheckedChange={setShowOrderNumber}
								disabled={!canEdit}
							/>
						</div>
					</div>
					{canEdit && (
						<Button
							type="button"
							onClick={handleSave}
							disabled={updateMutation.isPending}
						>
							{updateMutation.isPending && (
								<Loader2 className="mr-2 h-4 w-4 animate-spin" />
							)}
							{t("common.save")}
						</Button>
					)}
				</div>

				<div className="space-y-2">
					<p className="text-sm font-medium">{t("settings.receipt.preview")}</p>
					<div className="mx-auto max-w-[260px] rounded border border-dashed bg-muted/30 p-4 font-mono text-xs leading-relaxed">
						<div className="text-center">
							{showLogo && settings?.app_logo && (
								<img
									src={settings.app_logo}
									alt=""
									className="mx-auto mb-2 h-10 w-10 object-contain"
								/>
							)}
							<p className="font-bold">{storeName || "LokaKas"}</p>
							{storeAddress && <p>{storeAddress}</p>}
							{storePhone && <p>{storePhone}</p>}
							{receiptHeader && <p className="mt-1">{receiptHeader}</p>}
						</div>
						<div className="my-2 border-t border-dashed" />
						<div className="space-y-0.5">
							{showOrderNumber && (
								<div className="flex justify-between">
									<span>No:</span>
									<span>ORD-0001</span>
								</div>
							)}
							{showCashier && (
								<div className="flex justify-between">
									<span>Kasir:</span>
									<span>Admin</span>
								</div>
							)}
						</div>
						<div className="my-2 border-t border-dashed" />
						<div className="flex justify-between">
							<span>1x Kopi Susu</span>
							<span>Rp 18.000</span>
						</div>
						<div className="my-2 border-t border-dashed" />
						<div className="flex justify-between font-bold">
							<span>TOTAL</span>
							<span>Rp 18.000</span>
						</div>
						{receiptFooter && (
							<>
								<div className="my-2 border-t border-dashed" />
								<p className="text-center">{receiptFooter}</p>
							</>
						)}
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
