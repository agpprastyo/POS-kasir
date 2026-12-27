import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { meQueryOptions } from "../lib/api/query/auth";
import { hasPermission } from "../lib/auth/access";
import { getQueryClient } from "../lib/queryClient";
import { formatRupiah } from "../lib/utils";
import { MAX_AGE_MS, type OutboxEntry } from "./outbox";
import { listConflicts, removeConflict, retryConflict } from "./queue";

export function exportConflictsJson(entries: OutboxEntry[]) {
	const payload = entries.map((e) => ({
		clientOrderId: e.clientOrderId,
		localRef: e.localRef,
		createdAtClient: e.createdAtClient,
		items: e.snapshot.items,
		expectedTotal: e.snapshot.expectedTotal,
		conflict: e.conflict,
		lastError: e.lastError,
	}));
	const blob = new Blob([JSON.stringify(payload, null, 2)], {
		type: "application/json",
	});
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `offline-conflicts-${new Date().toISOString().slice(0, 10)}.json`;
	a.click();
	URL.revokeObjectURL(url);
}

const isOlderThanLimit = (iso: string, now = Date.now()) =>
	now - Date.parse(iso) >= MAX_AGE_MS;

export interface ConflictReviewDialogProps {
	onClose: () => void;
	/** Test override; defaults to checking `order.cancel` on the cached session user. */
	canDelete?: boolean;
	/** Test override; defaults to `listConflicts`. */
	loadEntries?: () => Promise<OutboxEntry[]>;
	/** Test override; defaults to `retryConflict`. */
	onRetry?: (clientOrderId: string) => Promise<void>;
	/** Test override; defaults to `removeConflict`. */
	onDelete?: (clientOrderId: string) => Promise<void>;
	/** Test override; defaults to `exportConflictsJson`. */
	onExport?: (entries: OutboxEntry[]) => void;
}

export function ConflictReviewDialog({
	onClose,
	canDelete,
	loadEntries = listConflicts,
	onRetry = retryConflict,
	onDelete = removeConflict,
	onExport = exportConflictsJson,
}: ConflictReviewDialogProps) {
	const { t } = useTranslation();
	const [entries, setEntries] = useState<OutboxEntry[]>([]);
	const [loading, setLoading] = useState(true);
	const [confirmId, setConfirmId] = useState<string | null>(null);
	const [busyId, setBusyId] = useState<string | null>(null);

	const user = getQueryClient()?.getQueryData<{
		role?: string;
		permissions?: readonly string[];
	}>(meQueryOptions().queryKey);
	const allowDelete = canDelete ?? hasPermission(user, "order.cancel");

	const reload = useCallback(async () => {
		setLoading(true);
		try {
			setEntries(await loadEntries());
		} finally {
			setLoading(false);
		}
	}, [loadEntries]);

	useEffect(() => {
		void reload();
	}, [reload]);

	const handleRetry = async (id: string) => {
		setBusyId(id);
		try {
			await onRetry(id);
			await reload();
		} finally {
			setBusyId(null);
		}
	};

	const handleDelete = async (id: string) => {
		setBusyId(id);
		try {
			await onDelete(id);
			setConfirmId(null);
			await reload();
		} finally {
			setBusyId(null);
		}
	};

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label={t("offline.conflicts.title")}
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
		>
			<div className="flex max-h-[85vh] w-full max-w-xl flex-col border border-border bg-background text-foreground">
				<div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
					<h2 className="text-base font-bold">
						{t("offline.conflicts.title")}
					</h2>
					<div className="flex items-center gap-2">
						{entries.length > 0 && (
							<button
								type="button"
								data-conflict-export
								onClick={() => onExport(entries)}
								className="min-h-11 border border-border px-3 text-xs font-semibold hover:bg-muted"
							>
								{t("offline.conflicts.export")}
							</button>
						)}
						<button
							type="button"
							aria-label={t("offline.conflicts.close")}
							onClick={onClose}
							className="min-h-11 min-w-11 border border-border px-3 text-xs font-semibold hover:bg-muted"
						>
							{t("offline.conflicts.close")}
						</button>
					</div>
				</div>

				<div className="flex-1 space-y-3 overflow-y-auto p-4">
					{loading ? (
						<p className="text-sm text-muted-foreground">
							{t("offline.syncing")}
						</p>
					) : entries.length === 0 ? (
						<p className="text-sm text-muted-foreground">
							{t("offline.conflicts.empty")}
						</p>
					) : (
						entries.map((entry) => {
							const stale = isOlderThanLimit(entry.createdAtClient);
							const busy = busyId === entry.clientOrderId;
							return (
								<div
									key={entry.clientOrderId}
									data-conflict-entry={entry.clientOrderId}
									className="space-y-2 border border-border p-3"
								>
									<div className="flex flex-wrap items-center justify-between gap-2">
										<span className="font-mono text-sm font-bold">
											{entry.localRef}
										</span>
										<span className="font-mono text-xs text-muted-foreground">
											{new Date(entry.createdAtClient).toLocaleString()}
										</span>
									</div>

									{stale && (
										<p
											data-conflict-stale
											className="border border-destructive bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive"
										>
											{t("offline.conflicts.stale_warning")}
										</p>
									)}

									<div className="space-y-1 text-xs">
										<p className="font-semibold text-destructive">
											{entry.conflict?.reason ?? "rejected"}
											{entry.conflict?.detail
												? `: ${entry.conflict.detail}`
												: ""}
										</p>
										<ul className="space-y-0.5 text-muted-foreground">
											{entry.snapshot.items.map((item) => (
												<li
													key={`${entry.clientOrderId}-${item.name}-${item.quantity}-${item.price}`}
												>
													{item.quantity}x {item.name} (
													{formatRupiah(item.price)})
												</li>
											))}
										</ul>
										<p className="font-mono font-bold text-foreground">
											{formatRupiah(entry.snapshot.expectedTotal)}
										</p>
									</div>

									<div className="flex flex-wrap items-center gap-2 pt-1">
										<button
											type="button"
											data-conflict-retry={entry.clientOrderId}
											disabled={busy}
											onClick={() => void handleRetry(entry.clientOrderId)}
											className="min-h-11 border border-border bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50"
										>
											{t("offline.conflicts.retry")}
										</button>

										{allowDelete &&
											(confirmId === entry.clientOrderId ? (
												<>
													<button
														type="button"
														data-conflict-confirm-delete={entry.clientOrderId}
														disabled={busy}
														onClick={() =>
															void handleDelete(entry.clientOrderId)
														}
														className="min-h-11 border border-destructive bg-destructive px-3 text-xs font-semibold text-destructive-foreground disabled:opacity-50"
													>
														{t("offline.conflicts.confirm_delete")}
													</button>
													<button
														type="button"
														onClick={() => setConfirmId(null)}
														className="min-h-11 border border-border px-3 text-xs font-semibold hover:bg-muted"
													>
														{t("offline.conflicts.cancel")}
													</button>
												</>
											) : (
												<button
													type="button"
													data-conflict-delete={entry.clientOrderId}
													disabled={busy}
													onClick={() => setConfirmId(entry.clientOrderId)}
													className="min-h-11 border border-border px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-50"
												>
													{t("offline.conflicts.delete")}
												</button>
											))}
									</div>
								</div>
							);
						})
					)}
				</div>
			</div>
		</div>
	);
}

export default ConflictReviewDialog;
