import type { BackupKind, BackupSettings } from "@pos-kasir/shared";
import { Download, Loader2 } from "lucide-react";
import { type FormEvent, useState } from "react";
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
import { RowActions } from "@/components/ui/row-actions";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	useBackupSettingsQuery,
	useBackupsQuery,
	useDownloadBackupMutation,
	useRunBackupMutation,
	useUpdateBackupSettingsMutation,
} from "@/lib/api/query/backups";
import { toast } from "@/lib/toast";
import { formatDate, formatDateTime, formatNumber } from "@/lib/utils";

const KINDS = ["daily", "weekly", "monthly"] as const;
const UNIT = { daily: "days", weekly: "weeks", monthly: "months" } as const;

const formatSize = (bytes: number) =>
	bytes < 1024 * 1024
		? `${formatNumber(Math.max(1, Math.round(bytes / 1024)))} KB`
		: `${formatNumber(Math.round(bytes / 1024 / 102.4) / 10)} MB`;

const parse = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));
const isValid = (n: number) => Number.isInteger(n) && n >= 0 && n <= 365;

function RetentionForm({ retention }: { retention: BackupSettings }) {
	const { t } = useTranslation();
	const mutation = useUpdateBackupSettingsMutation();
	const [values, setValues] = useState<Record<BackupKind, string>>({
		daily: String(retention.daily),
		weekly: String(retention.weekly),
		monthly: String(retention.monthly),
	});
	const invalid = KINDS.some((k) => !isValid(parse(values[k])));
	const dirty = KINDS.some((k) => parse(values[k]) !== retention[k]);

	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (invalid || !dirty) return;
		mutation.mutate(
			{
				daily: parse(values.daily),
				weekly: parse(values.weekly),
				monthly: parse(values.monthly),
			},
			{
				onSuccess: () => toast.success(t("settings.backup.retention_saved")),
				onError: () => toast.error(t("common.error.title")),
			},
		);
	};

	return (
		<form onSubmit={submit} className="space-y-4 border-t pt-4" noValidate>
			<div>
				<h3 className="font-medium text-sm">
					{t("settings.backup.retention_title")}
				</h3>
				<p className="text-muted-foreground text-sm">
					{t("settings.backup.retention_hint")}
				</p>
			</div>
			<div className="grid gap-4 sm:grid-cols-3">
				{KINDS.map((k) => {
					const bad = !isValid(parse(values[k]));
					return (
						<div key={k} className="grid gap-2">
							<Label htmlFor={`backup-${k}`}>
								{t(`settings.backup.keep_${k}`)}
							</Label>
							<div className="flex items-center gap-2">
								<Input
									id={`backup-${k}`}
									type="number"
									inputMode="numeric"
									min={0}
									max={365}
									value={values[k]}
									aria-invalid={bad}
									aria-describedby={bad ? `backup-${k}-err` : undefined}
									onChange={(e) =>
										setValues((v) => ({ ...v, [k]: e.target.value }))
									}
								/>
								<span className="text-muted-foreground text-sm">
									{t(`settings.backup.unit_${UNIT[k]}`)}
								</span>
							</div>
							{bad && (
								<p
									id={`backup-${k}-err`}
									role="alert"
									className="text-destructive text-sm"
								>
									{t("settings.backup.range_error")}
								</p>
							)}
						</div>
					);
				})}
			</div>
			<Button type="submit" disabled={mutation.isPending || invalid || !dirty}>
				{mutation.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
				{t("common.save")}
			</Button>
		</form>
	);
}

export function BackupCard() {
	const { t } = useTranslation();
	const { data: backups, isLoading } = useBackupsQuery();
	const { data: retention } = useBackupSettingsQuery();
	const runMutation = useRunBackupMutation();
	const download = useDownloadBackupMutation();

	const fail = () => toast.error(t("common.error.title"));
	const last = backups?.reduce<(typeof backups)[number] | undefined>(
		(a, b) =>
			!a || b.date + (b.uploadedAt ?? "") > a.date + (a.uploadedAt ?? "")
				? b
				: a,
		undefined,
	);

	return (
		<Card>
			<CardHeader>
				<div className="flex flex-wrap items-center justify-between gap-4">
					<div>
						<CardTitle>{t("settings.tabs.backup")}</CardTitle>
						<CardDescription>
							{last
								? t("settings.backup.last", {
										when: formatDateTime(last.uploadedAt ?? last.date),
									})
								: t("settings.backup.description")}
						</CardDescription>
					</div>
					<Button
						onClick={() =>
							runMutation.mutate(undefined, {
								onSuccess: () =>
									toast.success(t("settings.backup.run_success")),
								onError: fail,
							})
						}
						disabled={runMutation.isPending}
					>
						{runMutation.isPending && (
							<Loader2 className="mr-2 size-4 animate-spin" />
						)}
						{runMutation.isPending
							? t("settings.backup.running")
							: t("settings.backup.run_now")}
					</Button>
				</div>
			</CardHeader>
			<CardContent className="grid gap-6">
				<div className="@container rounded-sharp border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{t("settings.backup.table.date")}</TableHead>
								<TableHead>{t("settings.backup.table.kind")}</TableHead>
								<TableHead className="hidden text-right @sm:table-cell">
									{t("settings.backup.table.size")}
								</TableHead>
								<TableHead className="w-[1%] whitespace-nowrap text-right">
									{t("settings.backup.table.actions")}
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{!backups?.length ? (
								<TableRow>
									<TableCell
										colSpan={4}
										className="h-24 text-center text-muted-foreground"
									>
										{isLoading
											? t("common.loading")
											: t("settings.backup.table.empty")}
									</TableCell>
								</TableRow>
							) : (
								backups.map((b) => (
									<TableRow key={b.key}>
										<TableCell className="font-medium">
											{formatDate(b.date)}
										</TableCell>
										<TableCell>
											<Badge
												variant={b.kind === "daily" ? "default" : "secondary"}
											>
												{t(`settings.backup.kind.${b.kind}`)}
											</Badge>
										</TableCell>
										<TableCell className="hidden text-right text-muted-foreground text-sm @sm:table-cell">
											{formatSize(b.size)}
										</TableCell>
										<TableCell className="whitespace-nowrap text-right">
											<RowActions
												menuLabel={t("settings.backup.table.actions")}
												actions={[
													{
														key: "download",
														label: t("settings.backup.download"),
														icon: download.isPending ? Loader2 : Download,
														onSelect: () => {
															if (!download.isPending)
																download.mutate(b, { onError: fail });
														},
													},
												]}
											/>
										</TableCell>
									</TableRow>
								))
							)}
						</TableBody>
					</Table>
				</div>

				{retention && <RetentionForm retention={retention} />}
			</CardContent>
		</Card>
	);
}
