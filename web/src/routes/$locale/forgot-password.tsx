import { useForm } from "@tanstack/react-form";
import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import * as z from "zod";
import { SettingsPanel } from "@/components/SettingsPanel.tsx";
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
import { useRequestPasswordResetMutation } from "@/lib/api/query/auth";

export const Route = createFileRoute("/$locale/forgot-password")({
	ssr: false,
	component: ForgotPasswordPage,
});

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as
	| string
	| undefined;

function ForgotPasswordPage() {
	const { locale } = useParams({ from: "/$locale/forgot-password" });
	const { t } = useTranslation();
	const mutation = useRequestPasswordResetMutation();
	const [serverError, setServerError] = useState<string | null>(null);
	const [submitted, setSubmitted] = useState(false);
	const [disabled, setDisabled] = useState(false);
	const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
	const [resetKey, setResetKey] = useState(0);

	const form = useForm({
		defaultValues: { email: "" },
		validators: {
			onChange: z.object({
				email: z.string().email(),
			}),
		},
		onSubmit: async ({ value }) => {
			setServerError(null);
			setDisabled(false);
			try {
				const redirectTo = `${window.location.origin}/${locale}/reset-password`;
				await mutation.mutateAsync({
					email: value.email,
					redirectTo,
					turnstileToken: TURNSTILE_SITE_KEY
						? (turnstileToken ?? undefined)
						: undefined,
				});
				setSubmitted(true);
				// biome-ignore lint/suspicious/noExplicitAny: API error shape varies
			} catch (error: any) {
				const status = error?.response?.status;
				const data = error?.response?.data;
				const code = data?.code ?? data?.error;
				const retryAfter = Math.ceil(
					Number(error?.response?.headers?.["retry-after"]),
				);
				if (
					code === "RESET_PASSWORD_DISABLED" ||
					data?.message === "RESET_PASSWORD_DISABLED"
				) {
					setDisabled(true);
				} else if (status === 403 && TURNSTILE_SITE_KEY) {
					setServerError(t("auth.turnstile_failed"));
				} else if (status === 429) {
					setServerError(
						retryAfter > 0
							? t("auth.too_many_attempts_retry", { seconds: retryAfter })
							: t("auth.too_many_attempts"),
					);
				} else {
					setServerError(t("auth.forgot_failed"));
				}
				if (TURNSTILE_SITE_KEY) setResetKey((k) => k + 1);
			}
		},
	});

	return (
		<div className="min-h-screen flex flex-col p-4 sm:p-6 relative bg-linear-to-br from-primary/5 via-background to-amber/5">
			<div className="self-end z-10 mb-4">
				<SettingsPanel />
			</div>
			<div className="flex-1 flex items-center justify-center">
				<Card className="w-full max-w-md border-0 relative z-10">
					<CardHeader className="text-center pb-2 pt-8">
						<div className="flex items-center justify-center gap-3 mb-4">
							<img src="/logo.svg" alt="" className="h-14 w-14" />
							<span className="font-mono text-3xl font-semibold tracking-tight">
								{t("dashboard.brand_name")}
							</span>
						</div>
						<CardTitle className="text-2xl font-heading font-bold">
							{t("auth.forgot_title")}
						</CardTitle>
						<CardDescription className="text-sm">
							{t("auth.forgot_subtitle")}
						</CardDescription>
					</CardHeader>
					<CardContent className="px-8 pb-4">
						{submitted ? (
							<div
								role="status"
								className="text-sm bg-muted/50 p-4 rounded-sharp text-center"
							>
								{t("auth.forgot_sent")}
							</div>
						) : disabled ? (
							<div
								role="alert"
								className="text-destructive text-sm bg-destructive/10 p-4 rounded-sharp text-center"
							>
								{t("auth.forgot_disabled")}
							</div>
						) : (
							<form
								onSubmit={(e) => {
									e.preventDefault();
									e.stopPropagation();
									form.handleSubmit();
								}}
								className="space-y-5"
							>
								<form.Field
									name="email"
									children={(field) => (
										<div className="space-y-2">
											<Label
												htmlFor={field.name}
												className="text-sm font-medium"
											>
												{t("auth.email")}
											</Label>
											<Input
												id={field.name}
												name={field.name}
												value={field.state.value}
												onBlur={field.handleBlur}
												onChange={(e) => field.handleChange(e.target.value)}
												placeholder={t("auth.email_placeholder")}
												type="email"
												className="h-12 rounded-sharp"
											/>
										</div>
									)}
								/>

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

								<form.Subscribe
									selector={(state) => [state.canSubmit, state.isSubmitting]}
									children={([canSubmit, isSubmitting]) => (
										<Button
											type="submit"
											className="w-full h-12 rounded-sharp text-sm font-semibold"
											disabled={
												!canSubmit ||
												isSubmitting ||
												mutation.isPending ||
												(!!TURNSTILE_SITE_KEY && !turnstileToken)
											}
										>
											{isSubmitting || mutation.isPending
												? t("auth.forgot_sending")
												: t("auth.forgot_submit")}
										</Button>
									)}
								/>
							</form>
						)}
					</CardContent>
					<CardFooter className="px-8 pb-8 justify-center">
						<Link
							to="/$locale/login"
							params={{ locale }}
							className="text-sm font-medium text-primary hover:underline"
						>
							{t("auth.back_to_login")}
						</Link>
					</CardFooter>
				</Card>
			</div>
		</div>
	);
}
