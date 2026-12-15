import type { BackupInfo, BackupSettings, Envelope } from "@pos-kasir/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "@/lib/api/client";
import { useRBAC } from "@/lib/auth/rbac";

export const backupsQueryKey = ["backups"];
export const backupSettingsQueryKey = ["backup-settings"];

export function useBackupsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/backups");
	const query = useQuery({
		queryKey: backupsQueryKey,
		queryFn: async () => {
			const res = await axiosInstance.get<Envelope<BackupInfo[]>>("/backups");
			return res.data.data;
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
}

export function useRunBackupMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/backups/run");
	const mutation = useMutation({
		mutationFn: async () => {
			const res = await axiosInstance.post<Envelope<BackupInfo>>(
				"/backups/run",
				{},
			);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: backupsQueryKey });
		},
	});
	return { ...mutation, isAllowed };
}

export function useBackupSettingsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/backup");
	const query = useQuery({
		queryKey: backupSettingsQueryKey,
		queryFn: async () => {
			const res =
				await axiosInstance.get<Envelope<BackupSettings>>("/settings/backup");
			return res.data.data;
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
}

export function useUpdateBackupSettingsMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/settings/backup");
	const mutation = useMutation({
		mutationFn: async (data: BackupSettings) => {
			const res = await axiosInstance.put<Envelope<BackupSettings>>(
				"/settings/backup",
				data,
			);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: backupSettingsQueryKey });
		},
	});
	return { ...mutation, isAllowed };
}

/** Unduh satu backup terenkripsi `.sql.gz.enc` lewat API, simpan sebagai file (dekripsi: docs/backup-restore.md). */
export async function downloadBackup(kind: string, date: string) {
	const res = await axiosInstance.get(
		`/backups/${encodeURIComponent(kind)}/${encodeURIComponent(date)}/download`,
		{ responseType: "blob" },
	);
	const url = URL.createObjectURL(res.data as Blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `${kind}-${date}.sql.gz.enc`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
