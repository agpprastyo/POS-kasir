import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	useVerifyBackupCodeMutation,
	useVerifyTotpMutation,
} from "@/lib/api/query/auth";

interface LoginFormProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	auth: any;
	onSubmitSuccess: () => void;
	locale?: string;
}

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as
	| string
	| undefined;

export function LoginForm({
	t,
	auth,
	onSubmitSuccess,
	locale,
}: LoginFormProps) {
	const [serverError, setServerError] = useState<string | null>(null);
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
	const [resetKey, setResetKey] = useState(0);
	const [mfaRequired, setMfaRequired] = useState(false);
	const [mfaCode, setMfaCode] = useState("");
	const [useBackupCode, setUseBackupCode] = useState(false);
	const verifyTotp = useVerifyTotpMutation();
	const verifyBackup = useVerifyBackupCodeMutation();
	const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
	const canSubmit = emailValid && password.length > 0;

	const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		e.stopPropagation();
		if (!canSubmit || isSubmitting || auth.isLoading) return;
		setIsSubmitting(true);
		setServerError(null);
		try {
			const res = await auth.login(
				{ email, password },
				TURNSTILE_SITE_KEY ? (turnstileToken ?? undefined) : undefined,
			);
			if (res?.twoFactorRedirect) {
				setMfaRequired(true);
				return;
			}
			onSubmitSuccess();
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
		} catch (error: any) {
			// never log the error object: AxiosError carries the request headers and body (token, password)
			console.error("Login Failed:", error?.response?.status, error?.message);
			const status = error?.response?.status;
			const retryAfter = Math.ceil(
				Number(error?.response?.headers?.["retry-after"]),
			);
			let msg: string;
			if (status === 403 && TURNSTILE_SITE_KEY) {
				msg = t("auth.turnstile_failed");
			} else if (status === 429) {
				msg =
					retryAfter > 0
						? t("auth.too_many_attempts_retry", { seconds: retryAfter })
						: t("auth.too_many_attempts");
			} else {
				msg =
					error?.response?.data?.message ??
					error?.message ??
					t("auth.login_failed");
			}
			setServerError(msg);
			if (TURNSTILE_SITE_KEY) setResetKey((k) => k + 1);
		} finally {
			setIsSubmitting(false);
		}
	};

	const demoAccount = {
		email: "admin@example.com",
		password: "passwordrahasia",
	};

	const handleMfaSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setServerError(null);
		try {
			if (useBackupCode) {
				await verifyBackup.mutateAsync({ code: mfaCode.trim() });
			} else {
				await verifyTotp.mutateAsync({ code: mfaCode.trim() });
			}
			onSubmitSuccess();
		} catch (err) {
			const msg =
				(err as { response?: { data?: { message?: string } } })?.response?.data
					?.message ?? t("account.mfa.invalid_code");
			setServerError(msg);
		}
	};

	if (mfaRequired) {
		const mfaBusy = verifyTotp.isPending || verifyBackup.isPending;
		return (
			<Card className="w-full max-w-md border-0 relative z-10">
				<CardHeader className="text-center pb-2 pt-8">
					<CardTitle className="text-2xl font-heading font-bold">
						{t("account.mfa.title")}
					</CardTitle>
					<CardDescription className="text-sm">
						{useBackupCode
							? t("account.mfa.backup_codes_hint")
							: t("account.mfa.description")}
					</CardDescription>
				</CardHeader>
				<CardContent className="px-8 pb-6">
					<form onSubmit={handleMfaSubmit} className="space-y-4">
						<div className="space-y-1.5">
							<Label htmlFor="login-mfa-code">
								{useBackupCode
									? t("account.mfa.backup_codes_title")
									: t("account.mfa.code_label")}
							</Label>
							<Input
								id="login-mfa-code"
								inputMode={useBackupCode ? "text" : "numeric"}
								autoComplete="one-time-code"
								placeholder={useBackupCode ? "XXXX-XXXX" : "123456"}
								value={mfaCode}
								onChange={(e) => setMfaCode(e.target.value)}
							/>
						</div>
						{serverError && (
							<p className="text-sm text-destructive">{serverError}</p>
						)}
						<Button
							type="submit"
							className="w-full"
							disabled={mfaBusy || !mfaCode.trim()}
						>
							{t("account.mfa.verify_button")}
						</Button>
						<div className="flex justify-between text-xs">
							<button
								type="button"
								className="underline"
								onClick={() => {
									setUseBackupCode((v) => !v);
									setMfaCode("");
									setServerError(null);
								}}
							>
								{useBackupCode
									? t("account.mfa.code_label")
									: t("account.mfa.backup_codes_title")}
							</button>
							<button
								type="button"
								className="underline"
								onClick={() => {
									setMfaRequired(false);
									setMfaCode("");
									setServerError(null);
								}}
							>
								{t("common.cancel")}
							</button>
						</div>
					</form>
				</CardContent>
			</Card>
		);
	}

	return (
		<Card className="w-full max-w-md border-0 relative z-10">
			<CardHeader className="text-center pb-2 pt-8">
				<div className="flex items-center justify-center gap-3 mb-4">
					<img src="/logo.svg" alt="" className="h-14 w-14" />
					<span className="font-mono text-3xl font-semibold tracking-tight">
						{t("dashboard.brand_name")}
					</span>
				</div>
				<CardTitle className="text-2xl font-heading font-bold">
					{t("auth.welcome_back")}
				</CardTitle>
				<CardDescription className="text-sm">
					{t("auth.sign_in_subtitle")}
				</CardDescription>
			</CardHeader>
			<CardContent className="px-8 pb-4">
				<form onSubmit={handleSubmit} className="space-y-5">
					<div className="space-y-2">
						<Label htmlFor="email" className="text-sm font-medium">
							{t("auth.email")}
						</Label>
						<Input
							id="email"
							name="email"
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							placeholder={t("auth.email_placeholder")}
							type="email"
							autoComplete="email"
							aria-invalid={email.length > 0 && !emailValid}
							className="h-12 rounded-sharp"
						/>
						{email.length > 0 && !emailValid && (
							<p role="alert" className="text-sm font-medium text-destructive">
								{t("users.form.error_email_invalid")}
							</p>
						)}
					</div>

					<div className="space-y-2">
						<div className="flex items-center justify-between gap-2">
							<Label htmlFor="password" className="text-sm font-medium">
								{t("auth.password")}
							</Label>
							{locale && (
								<Link
									to="/$locale/forgot-password"
									params={{ locale }}
									className="text-sm font-medium text-primary hover:underline"
								>
									{t("auth.forgot_password")}
								</Link>
							)}
						</div>
						<Input
							id="password"
							name="password"
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							placeholder={t("auth.password_placeholder")}
							type="password"
							autoComplete="current-password"
							className="h-12 rounded-sharp"
						/>
					</div>

					{TURNSTILE_SITE_KEY && (
						<TurnstileWidget
							siteKey={TURNSTILE_SITE_KEY}
							onToken={setTurnstileToken}
							resetKey={resetKey}
						/>
					)}

					{serverError && (
						<div
							role="alert"
							className="text-destructive text-sm bg-destructive/10 p-3 rounded-sharp text-center"
						>
							{serverError}
						</div>
					)}
					<div className="pt-1">
						<Button
							type="submit"
							className="w-full h-12 rounded-sharp text-sm font-semibold"
							disabled={
								!canSubmit ||
								isSubmitting ||
								auth.isLoading ||
								(!!TURNSTILE_SITE_KEY && !turnstileToken)
							}
						>
							{isSubmitting || auth.isLoading
								? t("auth.signing_in")
								: t("auth.sign_in")}
						</Button>
					</div>
				</form>
			</CardContent>

			<CardFooter className="px-8 pb-8">
				<div className="w-full text-center text-sm text-muted-foreground bg-muted/50 rounded-sharp p-4">
					<p className="font-medium mb-1">{t("auth.demo_account")}</p>
					<p>
						{t("auth.email")}:{" "}
						<code className="text-sm bg-background px-1.5 py-0.5 rounded-sharp">
							{demoAccount.email}
						</code>
					</p>
					<p>
						{t("auth.password")}:{" "}
						<code className="text-sm bg-background px-1.5 py-0.5 rounded-sharp">
							{demoAccount.password}
						</code>
					</p>
				</div>
			</CardFooter>
		</Card>
	);
}
