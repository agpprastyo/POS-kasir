import { useEffect, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
	useMidtransSettingsQuery,
	useUpdateMidtransSettingsMutation,
} from "@/lib/api/query/settings";
import { toast } from "@/lib/toast";

export function MidtransSettingsCard() {
	const { t } = useTranslation();
	const { data, isLoading } = useMidtransSettingsQuery();
	const mutation = useUpdateMidtransSettingsMutation();
	const [isProduction, setIsProduction] = useState(false);
	const [serverKey, setServerKey] = useState("");

	useEffect(() => {
		if (data) {
			setIsProduction(data.isProduction);
		}
	}, [data]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			await mutation.mutateAsync({
				isProduction,
				...(serverKey.trim() ? { serverKey: serverKey.trim() } : {}),
			});
			setServerKey("");
			toast.success(t("settings.midtrans.saved"));
		} catch {
			toast.error(t("settings.midtrans.save_failed"));
		}
	};

	const handleClearKey = async () => {
		try {
			await mutation.mutateAsync({
				isProduction,
				clearServerKey: true,
			});
			setServerKey("");
			toast.success(t("settings.midtrans.key_cleared"));
		} catch {
			toast.error(t("settings.midtrans.save_failed"));
		}
	};

	return (
		<Card>
			<CardHeader>
				<div className="flex items-center justify-between gap-2">
					<CardTitle>{t("settings.midtrans.title")}</CardTitle>
					<Badge variant={data?.serverKeySet ? "default" : "secondary"}>
						{data?.serverKeySet
							? t("settings.midtrans.key_set")
							: t("settings.midtrans.key_unset")}
					</Badge>
				</div>
				<CardDescription>{t("settings.midtrans.description")}</CardDescription>
			</CardHeader>
			<CardContent>
				<form onSubmit={handleSubmit} className="space-y-4 max-w-md">
					<div className="flex items-center justify-between gap-4">
						<div className="space-y-0.5">
							<Label htmlFor="midtrans-is-production">
								{t("settings.midtrans.production_mode")}
							</Label>
							<p className="text-xs text-muted-foreground">
								{t("settings.midtrans.production_hint")}
							</p>
						</div>
						<Switch
							id="midtrans-is-production"
							checked={isProduction}
							onCheckedChange={setIsProduction}
							disabled={isLoading || mutation.isPending}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="midtrans-server-key">
							{t("settings.midtrans.server_key")}
						</Label>
						<Input
							id="midtrans-server-key"
							type="password"
							value={serverKey}
							onChange={(e) => setServerKey(e.target.value)}
							placeholder={
								data?.serverKeySet
									? t("settings.midtrans.server_key_placeholder_set")
									: t("settings.midtrans.server_key_placeholder_unset")
							}
							disabled={isLoading || mutation.isPending}
							autoComplete="new-password"
						/>
						<p className="text-xs text-muted-foreground">
							{t("settings.midtrans.source_label", {
								source: data?.source ?? "none",
							})}
						</p>
					</div>
					<div className="flex items-center gap-2">
						<Button
							type="submit"
							disabled={isLoading || mutation.isPending || !mutation.isAllowed}
						>
							{mutation.isPending
								? t("settings.midtrans.saving")
								: t("settings.midtrans.save")}
						</Button>
						{data?.source === "db" && (
							<Button
								type="button"
								variant="outline"
								onClick={handleClearKey}
								disabled={
									isLoading || mutation.isPending || !mutation.isAllowed
								}
							>
								{t("settings.midtrans.clear_key")}
							</Button>
						)}
					</div>
				</form>
			</CardContent>
		</Card>
	);
}
