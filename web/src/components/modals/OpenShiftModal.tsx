import { useForm, useStore } from "@tanstack/react-form";
import type React from "react";
import { useTranslation } from "react-i18next";
import * as z from "zod";
import { useDiscardGuard } from "@/components/common/DiscardGuard";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useShiftContext } from "@/context/ShiftContext";
import { useStartShift } from "@/hooks/useShift";

const startShiftSchema = z.object({
	startCash: z.number().min(0, "Start cash must be non-negative"),
	password: z.string().min(1, "Password is required"),
});

export const OpenShiftModal: React.FC = () => {
	const { t } = useTranslation();
	const { openShiftModalOpen, setOpenShiftModalOpen } = useShiftContext();
	const { mutate: startShift, isPending } = useStartShift();

	const form = useForm({
		defaultValues: {
			startCash: 0,
			password: "",
		},
		validators: {
			onChange: startShiftSchema,
		},

		onSubmit: async ({ value }) => {
			startShift(
				{ startingCash: value.startCash, password: value.password },
				{
					onSuccess: () => {
						setOpenShiftModalOpen(false);
						form.reset();
					},
				},
			);
		},
	});

	const dirty = useStore(form.store, (s) => s.isDirty);
	const close = () => {
		setOpenShiftModalOpen(false);
		form.reset();
	};
	const { guard, dialog } = useDiscardGuard(dirty, close);

	return (
		<Dialog
			open={openShiftModalOpen}
			onOpenChange={(o) => (o ? setOpenShiftModalOpen(true) : close())}
		>
			<DialogContent className="sm:max-w-[425px]" {...guard}>
				<DialogHeader>
					<DialogTitle>{t("shift.open_modal.title")}</DialogTitle>
					<DialogDescription>{t("shift.open_modal.desc")}</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={(e) => {
						e.preventDefault();
						e.stopPropagation();
						form.handleSubmit();
					}}
					className="space-y-4"
				>
					<form.Field
						name="startCash"
						children={(field) => (
							<div className="grid w-full gap-1.5">
								<Label htmlFor={field.name}>
									{t("shift.open_modal.start_cash")}
								</Label>
								<Input
									id={field.name}
									type="number"
									name={field.name}
									value={field.state.value}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(Number(e.target.value))}
									placeholder="0"
								/>
								{field.state.meta.errors.length > 0 && (
									<p className="text-sm text-destructive">
										{field.state.meta.errors
											.map((err) =>
												typeof err === "object"
													? // biome-ignore lint/suspicious/noExplicitAny: legacy any
														((err as any).message ?? JSON.stringify(err))
													: String(err),
											)
											.join(", ")}
									</p>
								)}
							</div>
						)}
					/>
					<form.Field
						name="password"
						children={(field) => (
							<div className="grid w-full gap-1.5">
								<Label htmlFor={field.name}>
									{t("shift.open_modal.password")}
								</Label>
								<Input
									id={field.name}
									type="password"
									name={field.name}
									value={field.state.value}
									onBlur={field.handleBlur}
									onChange={(e) => field.handleChange(e.target.value)}
									placeholder=""
								/>
								{field.state.meta.errors.length > 0 && (
									<p className="text-sm text-destructive">
										{field.state.meta.errors
											.map((err) =>
												typeof err === "object"
													? // biome-ignore lint/suspicious/noExplicitAny: legacy any
														((err as any).message ?? JSON.stringify(err))
													: String(err),
											)
											.join(", ")}
									</p>
								)}
							</div>
						)}
					/>
					<DialogFooter>
						<Button type="button" variant="outline" onClick={close}>
							{t("common.cancel")}
						</Button>
						<form.Subscribe
							selector={(state) => [state.canSubmit, state.isSubmitting]}
							children={([canSubmit, isSubmitting]) => (
								<Button
									type="submit"
									disabled={!canSubmit || isSubmitting || isPending}
								>
									{isPending
										? t("shift.open_modal.opening")
										: t("shift.open_modal.submit")}
								</Button>
							)}
						/>
					</DialogFooter>
				</form>
				{dialog}
			</DialogContent>
		</Dialog>
	);
};
