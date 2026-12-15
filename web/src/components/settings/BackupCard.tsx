import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
	useBackupSettingsQuery,
	useBackupsQuery,
	useDownloadBackupMutation,
	useRunBackupMutation,
	useUpdateBackupSettingsMutation,
} from "@/lib/api/query/backups";

const KINDS = ["daily", "weekly", "monthly"] as const;
type Kind = (typeof KINDS)[number];

export function BackupCard() {
	const { t } = useTranslation();
	const { data: backups } = useBackupsQuery();
	const { data: retention } = useBackupSettingsQuery();
	const runMutation = useRunBackupMutation();
	const retentionMutation = useUpdateBackupSettingsMutation();

	const fail = () => toast.error(t("common.error.title"));

	const download = useDownloadBackupMutation();

	const handleSaveRetention = (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		const f = new FormData(e.currentTarget);
		const n = (k: Kind) => {
			const v = String(f.get(k)).trim();
			return v === "" ? Number.NaN : Number(v);
		};
		if (KINDS.some((k) => !Number.isInteger(n(k)) || n(k) < 0 || n(k) > 365)) {
			fail();
			return;
		}
		retentionMutation.mutate(
			{ daily: n("daily"), weekly: n("weekly"), monthly: n("monthly") },
			{ onError: fail },
		);
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle className="flex items-center justify-between gap-4">
					{t("settings.tabs.backup")}
					<Button
						onClick={() => runMutation.mutate(undefined, { onError: fail })}
						disabled={runMutation.isPending}
					>
						{t("settings.backup.run_now")}
					</Button>
				</CardTitle>
			</CardHeader>
			<CardContent className="grid gap-6">
				<ul>
					{backups?.map((b) => (
						<li key={b.key}>
							<Button
								disabled={download.isPending}
								onClick={() => download.mutate(b, { onError: fail })}
							>
								{b.kind} {b.date}
							</Button>
						</li>
					))}
				</ul>

				<form
					key={retention ? "loaded" : "default"}
					onSubmit={handleSaveRetention}
					className="space-y-4 border-t pt-4"
				>
					<div className="grid gap-4 sm:grid-cols-3">
						{KINDS.map((k) => (
							<Input
								key={k}
								aria-label={k}
								name={k}
								type="number"
								min={0}
								max={365}
								defaultValue={retention?.[k]}
							/>
						))}
					</div>
					<Button type="submit" disabled={retentionMutation.isPending}>
						{t("common.save")}
					</Button>
				</form>
			</CardContent>
		</Card>
	);
}
