import { useForm, useStore } from "@tanstack/react-form";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Ban, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import * as z from "zod";
import { PREFILL } from "@/components/common/DiscardGuard";
import { FormSheet } from "@/components/common/FormSheet";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Button } from "@/components/ui/button.tsx";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Switch } from "@/components/ui/switch.tsx";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table.tsx";
import {
	type CancellationReason,
	cancellationReasonsManageQueryOptions,
	useCancellationReasonMutation,
} from "@/lib/api/query/cancel-reason.ts";

export function CancellationReasonsCard() {
	const { t } = useTranslation();
	const mutation = useCancellationReasonMutation();
	const canEdit = mutation.isAllowed;
	// Admin manages the full list (`?all=1`); other roles only see active reasons.
	const { data: reasonsList } = useSuspenseQuery(
		cancellationReasonsManageQueryOptions(canEdit),
	);

	const [editing, setEditing] = useState<CancellationReason | null>(null);
	const [formOpen, setFormOpen] = useState(false);
	const [deleting, setDeleting] = useState<CancellationReason | null>(null);
	const openForm = (r: CancellationReason | null) => {
		setEditing(r);
		setFormOpen(true);
	};

	return (
		<Card className="min-w-0">
			<CardHeader>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div>
						<CardTitle className="flex items-center gap-2">
							<Ban className="h-5 w-5" /> {t("settings.cancellation.title")}
						</CardTitle>
						<CardDescription>
							{t("settings.cancellation.description")}
						</CardDescription>
					</div>
					{canEdit && (
						<Button size="sm" onClick={() => openForm(null)}>
							<Plus className="mr-2 h-4 w-4" />{" "}
							{t("settings.cancellation.add_button")}
						</Button>
					)}
				</div>
			</CardHeader>
			<CardContent>
				<div className="border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{t("settings.cancellation.table.reason")}</TableHead>
								<TableHead>
									{t("settings.cancellation.table.description")}
								</TableHead>
								<TableHead className="w-[100px]">
									{t("settings.cancellation.table.status")}
								</TableHead>
								{canEdit && (
									<TableHead className="w-[110px] text-right">
										{t("common.actions")}
									</TableHead>
								)}
							</TableRow>
						</TableHeader>
						<TableBody>
							{reasonsList.length === 0 ? (
								<TableRow>
									<TableCell
										colSpan={canEdit ? 4 : 3}
										className="h-24 text-center text-muted-foreground"
									>
										{t("settings.cancellation.table.empty")}
									</TableCell>
								</TableRow>
							) : (
								reasonsList.map((item) => (
									<TableRow key={item.id}>
										<TableCell className="max-w-[200px] truncate font-medium">
											{item.reason}
										</TableCell>
										<TableCell
											className="max-w-[240px] truncate text-muted-foreground text-sm"
											title={item.description ?? undefined}
										>
											{item.description || "-"}
										</TableCell>
										<TableCell>
											{canEdit ? (
												<Switch
													checked={item.isActive}
													className="after:inset-x-0 after:-inset-y-3.5"
													disabled={mutation.isPending}
													aria-label={`${t("settings.cancellation.table.status")} ${item.reason}`}
													onCheckedChange={(isActive) =>
														mutation.mutate({
															kind: "save",
															id: item.id,
															body: {
																reason: item.reason,
																description: item.description,
																isActive,
															},
														})
													}
												/>
											) : (
												<Badge variant="default">
													{t("settings.cancellation.status.active")}
												</Badge>
											)}
										</TableCell>
										{canEdit && (
											<TableCell className="text-right">
												<Button
													variant="ghost"
													className="size-11 p-0"
													aria-label={`${t("common.edit")} ${item.reason}`}
													onClick={() => openForm(item)}
												>
													<Pencil className="h-4 w-4" />
												</Button>
												<Button
													variant="ghost"
													className="size-11 p-0 text-destructive"
													aria-label={`${t("common.delete")} ${item.reason}`}
													onClick={() => setDeleting(item)}
												>
													<Trash2 className="h-4 w-4" />
												</Button>
											</TableCell>
										)}
									</TableRow>
								))
							)}
						</TableBody>
					</Table>
				</div>
			</CardContent>

			<ReasonFormSheet
				open={formOpen}
				onOpenChange={setFormOpen}
				reason={editing}
			/>
			<AlertDialog
				open={!!deleting}
				onOpenChange={(o) => !o && setDeleting(null)}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{t("settings.cancellation.delete_title")}
						</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="font-semibold text-foreground">
								"{deleting?.reason}"
							</span>
							. {t("settings.cancellation.delete_warning")}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							disabled={mutation.isPending}
							onClick={() =>
								deleting && mutation.mutate({ kind: "delete", id: deleting.id })
							}
						>
							{t("common.delete")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</Card>
	);
}

function ReasonFormSheet({
	open,
	onOpenChange,
	reason,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	reason: CancellationReason | null;
}) {
	const { t } = useTranslation();
	const mutation = useCancellationReasonMutation();
	const form = useForm({
		defaultValues: { reason: "", description: "" },
		validators: {
			onChange: z.object({
				reason: z.string().trim().min(1).max(100),
				description: z.string().max(200),
			}),
		},
		onSubmit: async ({ value }) => {
			await mutation
				.mutateAsync({
					kind: "save",
					id: reason?.id,
					body: {
						reason: value.reason.trim(),
						description: value.description.trim() || null,
						isActive: reason?.isActive,
					},
				})
				.then(() => onOpenChange(false))
				.catch(() => {});
		},
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the sheet opens
	useEffect(() => {
		if (!open) return;
		form.reset();
		if (reason) {
			form.setFieldValue("reason", reason.reason, PREFILL);
			form.setFieldValue("description", reason.description ?? "", PREFILL);
		}
	}, [open, reason]);

	const dirty = useStore(form.store, (s) => s.isDirty);

	return (
		<FormSheet
			open={open}
			onOpenChange={onOpenChange}
			dirty={dirty}
			title={
				reason
					? t("settings.cancellation.form.title_edit")
					: t("settings.cancellation.form.title_add")
			}
			description={t("settings.cancellation.form.description")}
			footer={
				<form.Subscribe
					selector={(s) => s.canSubmit}
					children={(canSubmit) => (
						<Button
							type="submit"
							form="cancellation-reason-form"
							disabled={!canSubmit || mutation.isPending}
						>
							{t("common.save")}
						</Button>
					)}
				/>
			}
		>
			<form
				id="cancellation-reason-form"
				className="grid gap-4"
				onSubmit={(e) => {
					e.preventDefault();
					e.stopPropagation();
					form.handleSubmit();
				}}
			>
				<form.Field
					name="reason"
					children={(f) => (
						<div className="grid gap-2">
							<Label htmlFor="reason">
								{t("settings.cancellation.table.reason")}
							</Label>
							<Input
								id="reason"
								maxLength={100}
								value={f.state.value}
								onBlur={f.handleBlur}
								onChange={(e) => f.handleChange(e.target.value)}
							/>
						</div>
					)}
				/>
				<form.Field
					name="description"
					children={(f) => (
						<div className="grid gap-2">
							<Label htmlFor="description">
								{t("settings.cancellation.table.description")}
							</Label>
							<Input
								id="description"
								maxLength={200}
								value={f.state.value}
								onBlur={f.handleBlur}
								onChange={(e) => f.handleChange(e.target.value)}
							/>
						</div>
					)}
				/>
			</form>
		</FormSheet>
	);
}
