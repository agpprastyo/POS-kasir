import type { SmtpDnsCheckResponse } from "@lokakas/shared";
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
	useCheckSmtpDnsMutation,
	useSendSmtpTestEmailMutation,
	useSmtpSettingsQuery,
	useUpdateSmtpSettingsMutation,
} from "@/lib/api/query/settings";
import { toast } from "@/lib/toast";

function statusVariant(status: "pass" | "missing" | "skipped" | "error") {
	if (status === "pass") return "default" as const;
	if (status === "skipped") return "secondary" as const;
	return "destructive" as const;
}

export function SmtpSettingsCard() {
	const { t } = useTranslation();
	const { data, isLoading } = useSmtpSettingsQuery();
	const saveMutation = useUpdateSmtpSettingsMutation();
	const dnsMutation = useCheckSmtpDnsMutation();
	const testMutation = useSendSmtpTestEmailMutation();

	const [host, setHost] = useState("");
	const [port, setPort] = useState<465 | 587>(587);
	const [secure, setSecure] = useState(false);
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [fromEmail, setFromEmail] = useState("");
	const [fromName, setFromName] = useState("");
	const [dkimSelector, setDkimSelector] = useState("");
	const [testTo, setTestTo] = useState("");
	const [dnsResult, setDnsResult] = useState<SmtpDnsCheckResponse | null>(null);

	useEffect(() => {
		if (data) {
			setHost(data.host);
			setPort(data.port);
			setSecure(data.secure);
			setUsername(data.username);
			setFromEmail(data.fromEmail);
			setFromName(data.fromName);
			setDkimSelector(data.dkimSelector);
		}
	}, [data]);

	const handleSave = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			await saveMutation.mutateAsync({
				host,
				port,
				secure,
				username,
				...(password ? { password } : {}),
				fromEmail,
				fromName: fromName || undefined,
				dkimSelector: dkimSelector || undefined,
			});
			setPassword("");
			toast.success(t("settings.smtp.saved"));
		} catch {
			toast.error(t("settings.smtp.save_failed"));
		}
	};

	const handleClearPassword = async () => {
		try {
			await saveMutation.mutateAsync({
				host,
				port,
				secure,
				username,
				fromEmail,
				fromName: fromName || undefined,
				dkimSelector: dkimSelector || undefined,
				clearPassword: true,
			});
			setPassword("");
			toast.success(t("settings.smtp.password_cleared"));
		} catch {
			toast.error(t("settings.smtp.save_failed"));
		}
	};

	const handleCheckDns = async () => {
		try {
			const res = await dnsMutation.mutateAsync();
			setDnsResult(res);
		} catch {
			toast.error(t("settings.smtp.dns_failed"));
		}
	};

	const handleSendTest = async () => {
		if (!testTo.trim()) return;
		try {
			await testMutation.mutateAsync({ to: testTo.trim() });
			toast.success(t("settings.smtp.test_sent"));
		} catch {
			toast.error(t("settings.smtp.test_failed"));
		}
	};

	return (
		<Card>
			<CardHeader>
				<div className="flex items-center justify-between gap-2">
					<CardTitle>{t("settings.smtp.title")}</CardTitle>
					<Badge variant={data?.passwordSet ? "default" : "secondary"}>
						{data?.passwordSet
							? t("settings.smtp.password_set")
							: t("settings.smtp.password_unset")}
					</Badge>
				</div>
				<CardDescription>{t("settings.smtp.description")}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-6">
				<form onSubmit={handleSave} className="space-y-4 max-w-lg">
					<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
						<div className="space-y-2 sm:col-span-2">
							<Label htmlFor="smtp-host">{t("settings.smtp.host")}</Label>
							<Input
								id="smtp-host"
								value={host}
								onChange={(e) => setHost(e.target.value)}
								placeholder="smtp-relay.brevo.com"
								disabled={isLoading || saveMutation.isPending}
								required
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="smtp-port">{t("settings.smtp.port")}</Label>
							<select
								id="smtp-port"
								value={port}
								onChange={(e) => {
									const next = Number(e.target.value) === 465 ? 465 : 587;
									setPort(next);
									setSecure(next === 465);
								}}
								disabled={isLoading || saveMutation.isPending}
								className="flex h-10 w-full rounded-sharp border border-input bg-background px-3 py-2 text-sm"
							>
								<option value={587}>587 (STARTTLS)</option>
								<option value={465}>465 (TLS)</option>
							</select>
						</div>
					</div>

					<div className="flex items-center justify-between gap-4">
						<Label htmlFor="smtp-secure">{t("settings.smtp.secure")}</Label>
						<Switch
							id="smtp-secure"
							checked={secure}
							onCheckedChange={setSecure}
							disabled={isLoading || saveMutation.isPending}
						/>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<div className="space-y-2">
							<Label htmlFor="smtp-username">
								{t("settings.smtp.username")}
							</Label>
							<Input
								id="smtp-username"
								value={username}
								onChange={(e) => setUsername(e.target.value)}
								disabled={isLoading || saveMutation.isPending}
								required
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="smtp-password">
								{t("settings.smtp.password")}
							</Label>
							<Input
								id="smtp-password"
								type="password"
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								placeholder={
									data?.passwordSet
										? t("settings.smtp.password_placeholder_set")
										: t("settings.smtp.password_placeholder_unset")
								}
								disabled={isLoading || saveMutation.isPending}
								autoComplete="new-password"
							/>
						</div>
					</div>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<div className="space-y-2">
							<Label htmlFor="smtp-from-email">
								{t("settings.smtp.from_email")}
							</Label>
							<Input
								id="smtp-from-email"
								type="email"
								value={fromEmail}
								onChange={(e) => setFromEmail(e.target.value)}
								placeholder="noreply@domainanda.com"
								disabled={isLoading || saveMutation.isPending}
								required
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="smtp-from-name">
								{t("settings.smtp.from_name")}
							</Label>
							<Input
								id="smtp-from-name"
								value={fromName}
								onChange={(e) => setFromName(e.target.value)}
								placeholder="LokaKas"
								disabled={isLoading || saveMutation.isPending}
							/>
						</div>
					</div>

					<div className="space-y-2">
						<Label htmlFor="smtp-dkim-selector">
							{t("settings.smtp.dkim_selector")}
						</Label>
						<Input
							id="smtp-dkim-selector"
							value={dkimSelector}
							onChange={(e) => setDkimSelector(e.target.value)}
							placeholder="mail"
							disabled={isLoading || saveMutation.isPending}
						/>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						<Button
							type="submit"
							disabled={
								isLoading || saveMutation.isPending || !saveMutation.isAllowed
							}
						>
							{saveMutation.isPending
								? t("settings.smtp.saving")
								: t("settings.smtp.save")}
						</Button>
						{data?.passwordSet && (
							<Button
								type="button"
								variant="outline"
								onClick={handleClearPassword}
								disabled={saveMutation.isPending || !saveMutation.isAllowed}
							>
								{t("settings.smtp.clear_password")}
							</Button>
						)}
						<Button
							type="button"
							variant="outline"
							onClick={handleCheckDns}
							disabled={dnsMutation.isPending || !fromEmail}
						>
							{dnsMutation.isPending
								? t("settings.smtp.checking_dns")
								: t("settings.smtp.check_dns")}
						</Button>
					</div>
				</form>

				{dnsResult && (
					<div className="rounded-sharp border p-4 space-y-2 max-w-lg">
						<p className="text-sm font-medium">
							{t("settings.smtp.dns_title", { domain: dnsResult.domain })}
						</p>
						<div className="flex flex-wrap gap-2">
							<Badge variant={statusVariant(dnsResult.spf.status)}>
								SPF: {dnsResult.spf.status}
							</Badge>
							<Badge variant={statusVariant(dnsResult.dkim.status)}>
								DKIM: {dnsResult.dkim.status}
							</Badge>
							<Badge variant={statusVariant(dnsResult.dmarc.status)}>
								DMARC: {dnsResult.dmarc.status}
							</Badge>
						</div>
						{dnsResult.warnings.length > 0 && (
							<p className="text-xs text-destructive">
								{dnsResult.warnings.join(", ")}
							</p>
						)}
					</div>
				)}

				<div className="border-t pt-4 space-y-2 max-w-lg">
					<Label htmlFor="smtp-test-to">{t("settings.smtp.test_email")}</Label>
					<div className="flex gap-2">
						<Input
							id="smtp-test-to"
							type="email"
							value={testTo}
							onChange={(e) => setTestTo(e.target.value)}
							placeholder="admin@domainanda.com"
							disabled={testMutation.isPending}
						/>
						<Button
							type="button"
							variant="outline"
							onClick={handleSendTest}
							disabled={
								testMutation.isPending || !testTo.trim() || !data?.passwordSet
							}
						>
							{testMutation.isPending
								? t("settings.smtp.sending_test")
								: t("settings.smtp.send_test")}
						</Button>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
