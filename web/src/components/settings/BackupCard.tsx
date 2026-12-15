import { Download, Loader2, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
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
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	downloadBackup,
	useBackupSettingsQuery,
	useBackupsQuery,
	useRunBackupMutation,
	useUpdateBackupSettingsMutation,
} from "@/lib/api/query/backups";

function formatSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function BackupCard() {
	const { t } = useTranslation();
	const { data: backups, isLoading } = useBackupsQuery();
	const { data: retention } = useBackupSettingsQuery();
	const runMutation = useRunBackupMutation();
	const retentionMutation = useUpdateBackupSettingsMutation();

	const [daily, setDaily] = useState("7");
	const [weekly, setWeekly] = useState("4");
	const [monthly, setMonthly] = useState("12");

	useEffect(() => {
		if (retention) {
			setDaily(String(retention.daily));
			setWeekly(String(retention.weekly));
			setMonthly(String(retention.monthly));
		}
	}, [retention]);

	const handleRun = () => {
		runMutation.mutate(undefined, {
			onSuccess: () => toast.success(t("settings.backup.run_success")),
			onError: () => toast.error(t("settings.backup.run_failed")),
		});
	};

	const [downloading, setDownloading] = useState<string | null>(null);
	const handleDownload = (kind: string, date: string) => {
		setDownloading(`${kind}/${date}`);
		downloadBackup(kind, date)
			.catch(() => toast.error(t("settings.backup.download_failed")))
			.finally(() => setDownloading(null));
	};

	const handleSaveRetention = () => {
		const values = [daily, weekly, monthly].map((v) =>
			v.trim() === "" ? Number.NaN : Number(v),
		);
		if (values.some((v) => !Number.isInteger(v) || v < 0 || v > 365)) {
			toast.error(t("settings.backup.retention_invalid"));
			return;
		}
		retentionMutation.mutate(
			{
				daily: values[0] ?? 7,
				weekly: values[1] ?? 4,
				monthly: values[2] ?? 12,
			},
			{
				onSuccess: () => toast.success(t("settings.backup.retention_saved")),
				onError: () => toast.error(t("settings.backup.retention_failed")),
			},
		);
	};

	return (
		<Card>
			<CardHeader>
				<div className="flex items-start justify-between gap-4">
					<div>
						<CardTitle>{t("settings.backup.title")}</CardTitle>
						<CardDescription>
							{t("settings.backup.description")}
						</CardDescription>
					</div>
					<Button
						onClick={handleRun}
						disabled={runMutation.isPending || !runMutation.isAllowed}
					>
						{runMutation.isPending ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							<Play className="h-4 w-4" />
						)}
						{runMutation.isPending
							? t("settings.backup.running")
							: t("settings.backup.run_now")}
					</Button>
				</div>
			</CardHeader>
			<CardContent className="space-y-6">
				{isLoading ? (
					<div className="flex h-40 items-center justify-center">
						<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
					</div>
				) : !backups || backups.length === 0 ? (
					<div className="flex h-20 items-center justify-center rounded-sharp border border-dashed text-muted-foreground">
						{t("settings.backup.empty")}
					</div>
				) : (
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>{t("settings.backup.date")}</TableHead>
								<TableHead>{t("settings.backup.kind")}</TableHead>
								<TableHead>{t("settings.backup.size")}</TableHead>
								<TableHead>{t("settings.backup.actions")}</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{backups.map((b) => (
								<TableRow key={b.key}>
									<TableCell>{b.date}</TableCell>
									<TableCell>{t(`settings.backup.kind_${b.kind}`)}</TableCell>
									<TableCell>{formatSize(b.size)}</TableCell>
									<TableCell>
										<Button
											type="button"
											variant="outline"
											size="sm"
											disabled={downloading !== null}
											onClick={() => handleDownload(b.kind, b.date)}
										>
											<Download className="h-4 w-4" />
											{t("settings.backup.download")}
										</Button>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}

				<div className="space-y-4 border-t pt-4">
					<div>
						<h3 className="font-semibold">
							{t("settings.backup.retention_title")}
						</h3>
						<p className="text-sm text-muted-foreground">
							{t("settings.backup.retention_help")}
						</p>
					</div>
					<div className="grid gap-4 sm:grid-cols-3">
						<div className="grid gap-1.5">
							<Label htmlFor="backup-retention-daily">
								{t("settings.backup.retention_daily")}
							</Label>
							<Input
								id="backup-retention-daily"
								type="number"
								min={0}
								max={365}
								value={daily}
								onChange={(e) => setDaily(e.target.value)}
							/>
						</div>
						<div className="grid gap-1.5">
							<Label htmlFor="backup-retention-weekly">
								{t("settings.backup.retention_weekly")}
							</Label>
							<Input
								id="backup-retention-weekly"
								type="number"
								min={0}
								max={365}
								value={weekly}
								onChange={(e) => setWeekly(e.target.value)}
							/>
						</div>
						<div className="grid gap-1.5">
							<Label htmlFor="backup-retention-monthly">
								{t("settings.backup.retention_monthly")}
							</Label>
							<Input
								id="backup-retention-monthly"
								type="number"
								min={0}
								max={365}
								value={monthly}
								onChange={(e) => setMonthly(e.target.value)}
							/>
						</div>
					</div>
					<Button
						onClick={handleSaveRetention}
						disabled={
							retentionMutation.isPending || !retentionMutation.isAllowed
						}
					>
						{retentionMutation.isPending && (
							<Loader2 className="h-4 w-4 animate-spin" />
						)}
						{t("settings.backup.retention_save")}
					</Button>
				</div>
			</CardContent>
		</Card>
	);
}
