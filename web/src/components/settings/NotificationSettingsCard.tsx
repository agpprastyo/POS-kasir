import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
	useNotificationSettingsQuery,
	useTestNotificationMutation,
	useUpdateNotificationSettingsMutation,
} from "@/lib/api/query/settings";
import { toast } from "@/lib/toast";

export function NotificationSettingsCard() {
	const { t } = useTranslation();
	const { data, isLoading } = useNotificationSettingsQuery();
	const save = useUpdateNotificationSettingsMutation();
	const test = useTestNotificationMutation();
	const [f, setF] = useState({
		enabled: false,
		sendHour: 21,
		emailEnabled: false,
		emailRecipients: "",
		telegramEnabled: false,
		telegramBotToken: "",
		telegramChatId: "",
		includeSales: true,
		includeLowStock: true,
		includeShifts: true,
	});

	useEffect(() => {
		if (!data) return;
		setF((p) => ({
			...p,
			...data,
			emailRecipients: data.emailRecipients.join(", "),
			telegramBotToken: "",
		}));
	}, [data]);

	const busy = isLoading || save.isPending;
	const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) =>
		setF((p) => ({ ...p, [k]: v }));

	const submit = async (clearToken = false) => {
		try {
			await save.mutateAsync({
				enabled: f.enabled,
				sendHour: f.sendHour,
				emailEnabled: f.emailEnabled,
				emailRecipients: f.emailRecipients
					.split(",")
					.map((x) => x.trim())
					.filter(Boolean),
				telegramEnabled: f.telegramEnabled,
				telegramChatId: f.telegramChatId || undefined,
				includeSales: f.includeSales,
				includeLowStock: f.includeLowStock,
				includeShifts: f.includeShifts,
				...(clearToken
					? { clearTelegramBotToken: true }
					: f.telegramBotToken
						? { telegramBotToken: f.telegramBotToken }
						: {}),
			});
			set("telegramBotToken", "");
			toast.success(t("settings.notif.saved"));
		} catch {
			toast.error(t("settings.notif.failed"));
		}
	};

	const row = (id: string, label: string, key: keyof typeof f) => (
		<div className="flex items-center justify-between gap-4">
			<Label htmlFor={id}>{t(label)}</Label>
			<Switch
				id={id}
				checked={Boolean(f[key])}
				onCheckedChange={(v) => set(key, v as never)}
				disabled={busy}
			/>
		</div>
	);

	return (
		<Card>
			<CardHeader>
				<div className="flex items-center justify-between gap-2">
					<CardTitle>{t("settings.notif.title")}</CardTitle>
					<Badge variant={data?.telegramBotTokenSet ? "default" : "secondary"}>
						TG:{" "}
						{t(
							data?.telegramBotTokenSet
								? "settings.smtp.password_set"
								: "settings.smtp.password_unset",
						)}
					</Badge>
				</div>
			</CardHeader>
			<CardContent>
				<form
					onSubmit={(e) => {
						e.preventDefault();
						void submit();
					}}
					className="space-y-4 max-w-lg"
				>
					{row("notif-enabled", "settings.notif.enabled", "enabled")}
					<div className="space-y-2">
						<Label htmlFor="notif-hour">{t("settings.notif.hour")}</Label>
						<Input
							id="notif-hour"
							type="number"
							min={0}
							max={23}
							value={f.sendHour}
							onChange={(e) => set("sendHour", Number(e.target.value))}
							disabled={busy}
						/>
					</div>
					{row("notif-email", "settings.notif.email", "emailEnabled")}
					<Input
						value={f.emailRecipients}
						onChange={(e) => set("emailRecipients", e.target.value)}
						placeholder="owner@domain.com"
						disabled={busy}
					/>
					{row("notif-tg", "settings.notif.telegram", "telegramEnabled")}
					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<Input
							type="password"
							value={f.telegramBotToken}
							onChange={(e) => set("telegramBotToken", e.target.value)}
							placeholder={t(
								data?.telegramBotTokenSet
									? "settings.smtp.password_placeholder_set"
									: "settings.notif.token",
							)}
							autoComplete="new-password"
							disabled={busy}
						/>
						<Input
							value={f.telegramChatId}
							onChange={(e) => set("telegramChatId", e.target.value)}
							placeholder={t("settings.notif.chat_id")}
							disabled={busy}
						/>
					</div>
					{row("notif-sales", "settings.notif.sales", "includeSales")}
					{row("notif-low", "settings.notif.low_stock", "includeLowStock")}
					{row("notif-shifts", "settings.notif.shifts", "includeShifts")}
					<div className="flex flex-wrap gap-2">
						<Button type="submit" disabled={busy || !save.isAllowed}>
							{t(
								save.isPending ? "settings.smtp.saving" : "settings.notif.save",
							)}
						</Button>
						{data?.telegramBotTokenSet && (
							<Button
								type="button"
								variant="outline"
								onClick={() => void submit(true)}
								disabled={busy || !save.isAllowed}
							>
								{t("settings.notif.clear")}
							</Button>
						)}
						<Button
							type="button"
							variant="outline"
							onClick={async () => {
								try {
									await test.mutateAsync();
									toast.success(t("settings.notif.sent"));
								} catch {
									toast.error(t("settings.notif.failed"));
								}
							}}
							disabled={test.isPending || !test.isAllowed}
						>
							{t("settings.smtp.send_test")}
						</Button>
					</div>
				</form>
			</CardContent>
		</Card>
	);
}
