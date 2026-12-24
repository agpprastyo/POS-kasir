import type { Shift } from "@pos-kasir/shared";
import { useForm, useStore } from "@tanstack/react-form";
import type React from "react";
import { useRef, useState } from "react";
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
import { useAuth } from "@/context/AuthContext";
import { useShiftContext } from "@/context/ShiftContext";
import { useEndShift } from "@/hooks/useShift";
import { toast } from "@/lib/toast";
import { formatRupiah } from "@/lib/utils";

const endShiftSchema = z.object({
	actualCashEnd: z.number().min(0, "Actual cash must be non-negative"),
});

export const CloseShiftModal: React.FC = () => {
	const { t } = useTranslation();
	const { user } = useAuth();
	const { closeShiftModalOpen, setCloseShiftModalOpen } = useShiftContext();
	const { mutate: endShift, isPending } = useEndShift();
	const [summary, setSummary] = useState<Shift | null>(null);
	// True only while the toast of the latest failed guard is the live one.
	const armed = useRef(false);
	const disarm = () => {
		armed.current = false;
		toast.dismiss("guard-failed");
	};

	const form = useForm({
		defaultValues: {
			actualCashEnd: 0,
		},
		validators: {
			onChange: endShiftSchema,
		},
		onSubmit: async ({ value }) => {
			disarm();
			const close = () =>
				endShift(
					{ endingCash: value.actualCashEnd },
					{
						onSuccess: (data) => {
							setSummary(data);
							form.reset();
						},
					},
				);
			// Queued offline sales would land on no (or another) shift: sync first (#404).
			// A failed guard (also a failed chunk load) fails closed; the toast action is the explicit way out (#630).
			const counts = await import("@/offline/outbox")
				.then((m) => m.guardCounts(user?.id))
				.catch(() => undefined);
			if (!counts) {
				armed.current = true;
				return toast.error(t("offline.guard_failed_shift"), {
					id: "guard-failed",
					duration: 15e3,
					action: {
						label: t("offline.skip_guard"),
						onClick: () => {
							if (armed.current) close();
							armed.current = false;
						},
					},
				});
			}
			const { blocking, kept } = counts;
			if (blocking)
				return toast.error(t("offline.shift_blocked", { count: blocking }), {
					id: "shift-blocked",
				});
			if (kept)
				toast.error(t("offline.kept_shift", { count: kept }), {
					id: "kept-shift",
				});
			close();
		},
	});

	const handleClose = () => {
		disarm();
		setCloseShiftModalOpen(false);
		setSummary(null);
	};

	const dirty = useStore(form.store, (s) => s.isDirty);
	const cancel = () => {
		disarm();
		setCloseShiftModalOpen(false);
		form.reset();
	};
	const { guard, dialog } = useDiscardGuard(dirty, cancel);

	if (summary) {
		// Show summary view
		const diff = (summary.endingCash ?? 0) - (summary.expectedCash ?? 0);
		const isShort = diff < 0;
		const isOver = diff > 0;

		return (
			<Dialog open={closeShiftModalOpen} onOpenChange={handleClose}>
				<DialogContent className="sm:max-w-[425px]">
					<DialogHeader>
						<DialogTitle>{t("shift.close_modal.title_summary")}</DialogTitle>
						<DialogDescription>
							{t("shift.close_modal.desc_summary")}
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-4 py-4">
						<div className="flex justify-between">
							<span className="text-muted-foreground">
								{t("shift.close_modal.start_cash")}
							</span>
							<span className="font-medium">
								{formatRupiah(summary.startingCash ?? 0)}
							</span>
						</div>
						<div className="flex justify-between">
							<span className="text-muted-foreground">
								{t("shift.close_modal.expected_cash")}
							</span>
							<span className="font-medium">
								{formatRupiah(summary.expectedCash ?? 0)}
							</span>
						</div>
						<div className="flex justify-between">
							<span className="text-muted-foreground">
								{t("shift.close_modal.actual_cash")}
							</span>
							<span className="font-medium">
								{formatRupiah(summary.endingCash ?? 0)}
							</span>
						</div>
						<div className="border-t pt-2 flex justify-between">
							<span className="font-bold">
								{t("shift.close_modal.difference")}
							</span>
							<span
								className={`font-bold ${isShort ? "text-destructive" : isOver ? "text-primary" : ""}`}
							>
								{formatRupiah(diff)}
							</span>
						</div>
					</div>
					<DialogFooter>
						<Button onClick={handleClose}>
							{t("shift.close_modal.close")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		);
	}

	return (
		<Dialog
			open={closeShiftModalOpen}
			onOpenChange={(o) => (o ? setCloseShiftModalOpen(true) : cancel())}
		>
			<DialogContent className="sm:max-w-[425px]" {...guard}>
				<DialogHeader>
					<DialogTitle>{t("shift.close_modal.title")}</DialogTitle>
					<DialogDescription>{t("shift.close_modal.desc")}</DialogDescription>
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
						name="actualCashEnd"
						children={(field) => (
							<div className="grid w-full gap-1.5">
								<Label htmlFor={field.name}>
									{t("shift.close_modal.actual_cash")}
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
					<DialogFooter>
						<Button type="button" variant="outline" onClick={cancel}>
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
										? t("shift.close_modal.closing")
										: t("shift.close_modal.submit")}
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
