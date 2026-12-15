import type { BackupInfo, BackupSettings, Envelope } from "@pos-kasir/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/api/client";

const backupsQueryKey = ["backups"];
const backupSettingsQueryKey = ["backup-settings"];

// The settings tab only renders for roles that may use these endpoints.
export const useBackupsQuery = () =>
	useQuery({
		queryKey: backupsQueryKey,
		queryFn: async () =>
			(await axiosInstance.get<Envelope<BackupInfo[]>>("/backups")).data.data,
	});

export const useBackupSettingsQuery = () =>
	useQuery({
		queryKey: backupSettingsQueryKey,
		queryFn: async () =>
			(await axiosInstance.get<Envelope<BackupSettings>>("/settings/backup"))
				.data.data,
	});

export function useRunBackupMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => axiosInstance.post("/backups/run", {}),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: backupsQueryKey }),
	});
}

export function useUpdateBackupSettingsMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (data: BackupSettings) =>
			axiosInstance.put("/settings/backup", data),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: backupSettingsQueryKey }),
	});
}

/** Unduh satu backup terenkripsi `.sql.gz.enc` lewat API, simpan sebagai file (dekripsi: docs/backup-restore.md). */
export const useDownloadBackupMutation = () =>
	useMutation({
		mutationFn: ({ kind, date }: { kind: string; date: string }) =>
			downloadBackup(kind, date),
	});

async function downloadBackup(kind: string, date: string) {
	// The http client reads bodies as text, which corrupts binary: plain fetch here.
	const res = await fetch(
		`${import.meta.env.VITE_API_BASE || "/api/v1"}/backups/${kind}/${date}/download`,
		{ credentials: "include" },
	);
	if (!res.ok) throw new Error(`Download failed: ${res.status}`);
	const url = URL.createObjectURL(await res.blob());
	const a = document.createElement("a");
	a.href = url;
	a.download = `${kind}-${date}.sql.gz.enc`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
