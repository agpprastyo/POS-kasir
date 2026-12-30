import {
	Check,
	Copy,
	Download,
	KeyRound,
	Loader2,
	ShieldCheck,
	ShieldOff,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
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

function extractTotpSecret(uri: string): string | null {
	try {
		return new URL(uri).searchParams.get("secret");
	} catch {
		return null;
	}
}

export function TwoFactorCard({ enabled }: TwoFactorCardProps) {
	const { t } = useTranslation();
	const [password, setPassword] = useState("");
	const [totpCode, setTotpCode] = useState("");
	const [setupUri, setSetupUri] = useState<string | null>(null);
	const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
	const [copiedSecret, setCopiedSecret] = useState(false);
	const [copiedCodes, setCopiedCodes] = useState(false);
	const [message, setMessage] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);

	const enableMutation = useEnableTwoFactorMutation();
	const verifyMutation = useVerifyTotpMutation();
	const disableMutation = useDisableTwoFactorMutation();
	const backupMutation = useGenerateBackupCodesMutation();

	const handleCopySecret = async (text: string) => {
		try {
			await navigator.clipboard.writeText(text);
			setCopiedSecret(true);
			setTimeout(() => setCopiedSecret(false), 2000);
		} catch {
			// clipboard unavailable
		}
	};

	const handleCopyBackupCodes = async (codes: string[]) => {
		try {
			await navigator.clipboard.writeText(codes.join("\n"));
			setCopiedCodes(true);
			setTimeout(() => setCopiedCodes(false), 2000);
		} catch {
			// clipboard unavailable
		}
	};

	const handleDownloadBackupCodes = (codes: string[]) => {
		const content = [
			"LokaKas - Kode Cadangan 2FA",
			"Simpan kode ini di tempat aman. Setiap kode hanya dapat digunakan sekali.",
			"",
			...codes,
		].join("\n");
		const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = "lokakas-2fa-backup-codes.txt";
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	};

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

	const setupSecret = setupUri ? extractTotpSecret(setupUri) : null;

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
					<div className="space-y-4 border border-hairline bg-card p-4">
						<p className="text-sm">{t("account.mfa.setup_hint")}</p>
						<div className="flex justify-center">
							<div className="border border-hairline bg-card p-3">
								<QRCodeSVG value={setupUri} size={180} />
							</div>
						</div>
						{setupSecret && (
							<div className="space-y-1.5">
								<Label className="text-xs text-muted-foreground">
									Kunci Manual
								</Label>
								<div className="flex items-center gap-2">
									<code className="min-w-0 flex-1 break-all border border-hairline bg-muted px-3 py-2.5 font-mono text-xs">
										{setupSecret}
									</code>
									<Button
										type="button"
										variant="outline"
										size="icon"
										aria-label="Salin kunci"
										className="h-11 w-11 shrink-0"
										onClick={() => handleCopySecret(setupSecret)}
									>
										{copiedSecret ? (
											<Check className="h-4 w-4 text-success" />
										) : (
											<Copy className="h-4 w-4" />
										)}
									</Button>
								</div>
							</div>
						)}
						<form onSubmit={handleVerify} className="space-y-2">
							<Label htmlFor="mfa-verify-code">
								{t("account.mfa.code_label")}
							</Label>
							<Input
								id="mfa-verify-code"
								inputMode="numeric"
								autoComplete="one-time-code"
								placeholder="123456"
								className="font-mono tabular-nums"
								value={totpCode}
								onChange={(e) => setTotpCode(e.target.value)}
							/>
							<Button
								type="submit"
								className="h-11 w-full md:w-auto"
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
					<div className="space-y-3 border border-hairline bg-card p-4">
						<p className="flex items-center gap-2 text-sm font-medium">
							<KeyRound className="h-4 w-4" />
							{t("account.mfa.backup_codes_title")}
						</p>
						<p className="text-muted-foreground text-xs">
							{t("account.mfa.backup_codes_hint")}
						</p>
						<div className="grid grid-cols-2 gap-1.5 font-mono text-xs">
							{backupCodes.map((code) => (
								<span key={code} className="bg-muted px-2 py-1.5 tabular-nums">
									{code}
								</span>
							))}
						</div>
						<div className="grid grid-cols-2 gap-2 pt-1">
							<Button
								type="button"
								variant="outline"
								className="h-11 w-full"
								onClick={() => handleCopyBackupCodes(backupCodes)}
							>
								{copiedCodes ? (
									<Check className="mr-2 h-4 w-4 text-success" />
								) : (
									<Copy className="mr-2 h-4 w-4" />
								)}
								{copiedCodes ? "Tersalin" : "Salin Semua"}
							</Button>
							<Button
								type="button"
								variant="outline"
								className="h-11 w-full"
								onClick={() => handleDownloadBackupCodes(backupCodes)}
							>
								<Download className="mr-2 h-4 w-4" />
								Unduh (.txt)
							</Button>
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
