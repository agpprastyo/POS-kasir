import { KeyRound, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert.tsx";
import { Button } from "@/components/ui/button.tsx";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import {
	useDisableTwoFactorMutation,
	useEnableTwoFactorMutation,
	useGenerateBackupCodesMutation,
	useVerifyTotpMutation,
} from "@/lib/api/query/auth.ts";

interface TwoFactorCardProps {
	enabled: boolean;
}

export function TwoFactorCard({ enabled }: TwoFactorCardProps) {
	const { t } = useTranslation();
	const [password, setPassword] = useState("");
	const [totpCode, setTotpCode] = useState("");
	const [setupUri, setSetupUri] = useState<string | null>(null);
	const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
	const [message, setMessage] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);

	const enableMutation = useEnableTwoFactorMutation();
	const verifyMutation = useVerifyTotpMutation();
	const disableMutation = useDisableTwoFactorMutation();
	const backupMutation = useGenerateBackupCodesMutation();

	const handleEnable = async (e: React.FormEvent) => {
		e.preventDefault();
		setMessage(null);
		try {
			const res = await enableMutation.mutateAsync({ password });
			setSetupUri(res.totpURI);
			setBackupCodes(res.backupCodes);
			setPassword("");
		} catch (err) {
			const msg =
				(err as { response?: { data?: { message?: string } } })?.response?.data
					?.message ?? t("account.mfa.error_fail");
			setMessage({ type: "error", text: msg });
		}
	};

	const handleVerify = async (e: React.FormEvent) => {
		e.preventDefault();
		setMessage(null);
		try {
			await verifyMutation.mutateAsync({ code: totpCode.trim() });
			setSetupUri(null);
			setTotpCode("");
			setMessage({ type: "success", text: t("account.mfa.enabled_success") });
		} catch (err) {
			const msg =
				(err as { response?: { data?: { message?: string } } })?.response?.data
					?.message ?? t("account.mfa.invalid_code");
			setMessage({ type: "error", text: msg });
		}
	};

	const handleDisable = async (e: React.FormEvent) => {
		e.preventDefault();
		setMessage(null);
		try {
			await disableMutation.mutateAsync({ password });
			setPassword("");
			setBackupCodes(null);
			setMessage({ type: "success", text: t("account.mfa.disabled_success") });
		} catch (err) {
			const msg =
				(err as { response?: { data?: { message?: string } } })?.response?.data
					?.message ?? t("account.mfa.error_fail");
			setMessage({ type: "error", text: msg });
		}
	};

	const handleRegenerate = async () => {
		if (!password) return;
		setMessage(null);
		try {
			const res = await backupMutation.mutateAsync({ password });
			setBackupCodes(res.backupCodes);
			setPassword("");
			setMessage({ type: "success", text: t("account.mfa.codes_regenerated") });
		} catch (err) {
			const msg =
				(err as { response?: { data?: { message?: string } } })?.response?.data
					?.message ?? t("account.mfa.error_fail");
			setMessage({ type: "error", text: msg });
		}
	};

	const busy =
		enableMutation.isPending ||
		verifyMutation.isPending ||
		disableMutation.isPending ||
		backupMutation.isPending;

	return (
		<Card>
			<CardHeader>
				<CardTitle className="flex items-center gap-2">
					{enabled ? (
						<ShieldCheck className="h-5 w-5" />
					) : (
						<ShieldOff className="h-5 w-5" />
					)}
					{t("account.mfa.title")}
				</CardTitle>
				<CardDescription>{t("account.mfa.description")}</CardDescription>
			</CardHeader>

			<CardContent className="space-y-4">
				{message && (
					<Alert variant={message.type === "error" ? "destructive" : "default"}>
						<AlertDescription>{message.text}</AlertDescription>
					</Alert>
				)}

				{setupUri && (
					<div className="space-y-3 rounded border p-3">
						<p className="text-sm">{t("account.mfa.setup_hint")}</p>
						<code className="block break-all rounded bg-muted p-2 text-xs">
							{setupUri}
						</code>
						<form onSubmit={handleVerify} className="space-y-2">
							<Label htmlFor="mfa-verify-code">
								{t("account.mfa.code_label")}
							</Label>
							<Input
								id="mfa-verify-code"
								inputMode="numeric"
								autoComplete="one-time-code"
								placeholder="123456"
								value={totpCode}
								onChange={(e) => setTotpCode(e.target.value)}
							/>
							<Button
								type="submit"
								disabled={busy || totpCode.trim().length < 6}
							>
								{verifyMutation.isPending && (
									<Loader2 className="mr-2 h-4 w-4 animate-spin" />
								)}
								{t("account.mfa.verify_button")}
							</Button>
						</form>
					</div>
				)}

				{backupCodes && backupCodes.length > 0 && (
					<div className="space-y-2 rounded border p-3">
						<p className="flex items-center gap-2 text-sm font-medium">
							<KeyRound className="h-4 w-4" />
							{t("account.mfa.backup_codes_title")}
						</p>
						<p className="text-muted-foreground text-xs">
							{t("account.mfa.backup_codes_hint")}
						</p>
						<div className="grid grid-cols-2 gap-1 font-mono text-xs">
							{backupCodes.map((code) => (
								<span key={code} className="rounded bg-muted px-2 py-1">
									{code}
								</span>
							))}
						</div>
					</div>
				)}

				{!setupUri && (
					<form
						onSubmit={enabled ? handleDisable : handleEnable}
						className="space-y-3"
					>
						<div className="space-y-1">
							<Label htmlFor="mfa-password">
								{t("account.mfa.password_label")}
							</Label>
							<Input
								id="mfa-password"
								type="password"
								autoComplete="current-password"
								value={password}
								onChange={(e) => setPassword(e.target.value)}
							/>
						</div>
						<CardFooter className="flex flex-wrap gap-2 px-0 pb-0">
							<Button
								type="submit"
								variant={enabled ? "destructive" : "default"}
								disabled={busy || !password}
							>
								{(enableMutation.isPending || disableMutation.isPending) && (
									<Loader2 className="mr-2 h-4 w-4 animate-spin" />
								)}
								{enabled
									? t("account.mfa.disable_button")
									: t("account.mfa.enable_button")}
							</Button>
							{enabled && (
								<Button
									type="button"
									variant="outline"
									disabled={busy || !password}
									onClick={handleRegenerate}
								>
									{backupMutation.isPending && (
										<Loader2 className="mr-2 h-4 w-4 animate-spin" />
									)}
									{t("account.mfa.regenerate_button")}
								</Button>
							)}
						</CardFooter>
					</form>
				)}
			</CardContent>
		</Card>
	);
}
