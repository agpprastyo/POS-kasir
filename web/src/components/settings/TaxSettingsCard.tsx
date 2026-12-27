import { DEFAULT_TAX_SETTINGS } from "@lokakas/shared";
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
	useTaxSettingsQuery,
	useUpdateTaxSettingsMutation,
} from "@/lib/api/query/settings";
import { toast } from "@/lib/toast";

export function TaxSettingsCard() {
	const { t } = useTranslation();
	const { data, isLoading } = useTaxSettingsQuery();
	const save = useUpdateTaxSettingsMutation();
	const [form, setForm] = useState(DEFAULT_TAX_SETTINGS);

	useEffect(() => {
		if (data) setForm(data);
	}, [data]);

	const busy = isLoading || save.isPending;

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			await save.mutateAsync(form);
			toast.success(t("settings.tax.saved"));
		} catch {
			toast.error(t("settings.tax.save_failed"));
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t("settings.tax.title")}</CardTitle>
				<CardDescription>{t("settings.tax.description")}</CardDescription>
			</CardHeader>
			<CardContent>
				<form onSubmit={handleSubmit} className="space-y-4 max-w-md">
					<div className="flex items-center justify-between gap-4">
						<Label htmlFor="tax-enabled">{t("settings.tax.enabled")}</Label>
						<Switch
							id="tax-enabled"
							checked={form.enabled}
							onCheckedChange={(v) => setForm((f) => ({ ...f, enabled: v }))}
							disabled={busy}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="tax-rate">{t("settings.tax.rate")}</Label>
						<Input
							id="tax-rate"
							type="number"
							min={0}
							max={100}
							step="0.1"
							value={form.taxRatePercent}
							onChange={(e) =>
								setForm((f) => ({
									...f,
									taxRatePercent: Number(e.target.value),
								}))
							}
							disabled={busy}
						/>
					</div>
					<div className="flex items-center justify-between gap-4">
						<Label htmlFor="tax-inclusive">{t("settings.tax.inclusive")}</Label>
						<Switch
							id="tax-inclusive"
							checked={form.taxInclusive}
							onCheckedChange={(v) =>
								setForm((f) => ({ ...f, taxInclusive: v }))
							}
							disabled={busy}
						/>
					</div>
					<div className="flex items-center justify-between gap-4">
						<Label htmlFor="service-charge-enabled">
							{t("settings.tax.service_charge_enabled")}
						</Label>
						<Switch
							id="service-charge-enabled"
							checked={form.serviceChargeEnabled}
							onCheckedChange={(v) =>
								setForm((f) => ({ ...f, serviceChargeEnabled: v }))
							}
							disabled={busy}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="service-charge-rate">
							{t("settings.tax.service_charge_rate")}
						</Label>
						<Input
							id="service-charge-rate"
							type="number"
							min={0}
							max={100}
							step="0.1"
							value={form.serviceChargePercent}
							onChange={(e) =>
								setForm((f) => ({
									...f,
									serviceChargePercent: Number(e.target.value),
								}))
							}
							disabled={busy}
						/>
					</div>
					<Button type="submit" disabled={busy || !save.isAllowed}>
						{t(save.isPending ? "settings.tax.saving" : "settings.tax.save")}
					</Button>
				</form>
			</CardContent>
		</Card>
	);
}
