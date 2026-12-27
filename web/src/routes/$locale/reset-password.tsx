import { useForm } from "@tanstack/react-form";
import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import * as z from "zod";
import { SettingsPanel } from "@/components/SettingsPanel.tsx";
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
import { useResetPasswordMutation } from "@/lib/api/query/auth";
import { strSearch } from "@/lib/searchParams";

export const Route = createFileRoute("/$locale/reset-password")({
	ssr: false,
	validateSearch: (search) => ({
		token: strSearch(search.token),
		error: strSearch(search.error),
	}),
	component: ResetPasswordPage,
});

function ResetPasswordPage() {
	const { locale } = useParams({ from: "/$locale/reset-password" });
	const { token, error: urlError } = Route.useSearch();
	const { t } = useTranslation();
	const mutation = useResetPasswordMutation();
	const [serverError, setServerError] = useState<string | null>(null);
	const [done, setDone] = useState(false);

	const invalidToken = !token || !!urlError;

	const form = useForm({
		defaultValues: { newPassword: "", confirmPassword: "" },
		validators: {
			onChange: z
				.object({
					newPassword: z.string().min(8, t("auth.password_min_length")),
					confirmPassword: z.string().min(1),
				})
				.refine((data) => data.newPassword === data.confirmPassword, {
					message: t("auth.password_mismatch"),
					path: ["confirmPassword"],
				}),
		},
		onSubmit: async ({ value }) => {
			if (!token) return;
			setServerError(null);
			try {
				await mutation.mutateAsync({
					token,
					newPassword: value.newPassword,
				});
				setDone(true);
				// biome-ignore lint/suspicious/noExplicitAny: API error shape varies
			} catch (error: any) {
				const msg = error?.response?.data?.message ?? t("auth.reset_failed");
				setServerError(msg);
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
							{t("auth.reset_title")}
						</CardTitle>
						<CardDescription className="text-sm">
							{t("auth.reset_subtitle")}
						</CardDescription>
					</CardHeader>
					<CardContent className="px-8 pb-4">
						{done ? (
							<div
								role="status"
								className="text-sm bg-muted/50 p-4 rounded-sharp text-center"
							>
								{t("auth.reset_success")}
							</div>
						) : invalidToken ? (
							<div
								role="alert"
								className="text-destructive text-sm bg-destructive/10 p-4 rounded-sharp text-center"
							>
								{t("auth.reset_invalid_token")}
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
									name="newPassword"
									children={(field) => (
										<div className="space-y-2">
											<Label
												htmlFor={field.name}
												className="text-sm font-medium"
											>
												{t("auth.new_password")}
											</Label>
											<Input
												id={field.name}
												name={field.name}
												value={field.state.value}
												onBlur={field.handleBlur}
												onChange={(e) => field.handleChange(e.target.value)}
												placeholder={t("auth.password_placeholder")}
												type="password"
												className="h-12 rounded-sharp"
											/>
											{field.state.meta.errors.length > 0 && (
												<em
													role="alert"
													className="text-sm font-medium text-destructive"
												>
													{field.state.meta.errors
														.map((err) =>
															typeof err === "object" && err !== null
																? String(
																		(err as { message?: string }).message ??
																			err,
																	)
																: String(err),
														)
														.join(", ")}
												</em>
											)}
										</div>
									)}
								/>

								<form.Field
									name="confirmPassword"
									children={(field) => (
										<div className="space-y-2">
											<Label
												htmlFor={field.name}
												className="text-sm font-medium"
											>
												{t("auth.confirm_password")}
											</Label>
											<Input
												id={field.name}
												name={field.name}
												value={field.state.value}
												onBlur={field.handleBlur}
												onChange={(e) => field.handleChange(e.target.value)}
												placeholder={t("auth.password_placeholder")}
												type="password"
												className="h-12 rounded-sharp"
											/>
											{field.state.meta.errors.length > 0 && (
												<em
													role="alert"
													className="text-sm font-medium text-destructive"
												>
													{field.state.meta.errors
														.map((err) =>
															typeof err === "object" && err !== null
																? String(
																		(err as { message?: string }).message ??
																			err,
																	)
																: String(err),
														)
														.join(", ")}
												</em>
											)}
										</div>
									)}
								/>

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
												!canSubmit || isSubmitting || mutation.isPending
											}
										>
											{isSubmitting || mutation.isPending
												? t("auth.reset_saving")
												: t("auth.reset_submit")}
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
