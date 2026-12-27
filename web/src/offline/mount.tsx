import {
	lazy,
	Suspense,
	useEffect,
	useState,
	useSyncExternalStore,
} from "react";
import ReactDOM from "react-dom/client";
import { useTranslation } from "react-i18next";
import { startQueue, syncNow, useQueueState } from "./queue";

const ConflictReviewDialog = lazy(() => import("./ConflictReviewDialog"));

const subscribe = (cb: () => void) => {
	addEventListener("online", cb);
	addEventListener("offline", cb);
	return () => {
		removeEventListener("online", cb);
		removeEventListener("offline", cb);
	};
};

// Offline badge and/or queue count; the retry button shows whenever entries wait online.
function StatusIndicator() {
	const { t } = useTranslation();
	const online = useSyncExternalStore(subscribe, () => navigator.onLine);
	const { count, conflictCount, syncing } = useQueueState();
	const [reviewOpen, setReviewOpen] = useState(false);
	useEffect(startQueue, []);
	if (online && !count && !reviewOpen) return null;
	return (
		<>
			<div className="fixed bottom-4 left-4 z-50 flex flex-wrap items-center gap-2 bg-brand px-3 py-1 text-sm font-semibold text-on-brand">
				{!online && (
					<span role="status" data-offline-indicator>
						{t("offline.badge")}
					</span>
				)}
				{count > 0 && (
					<span role="status" data-queue-count={count}>
						{t("offline.queue", { count })}
					</span>
				)}
				{conflictCount > 0 && (
					<button
						type="button"
						data-queue-conflicts={conflictCount}
						onClick={() => setReviewOpen(true)}
						className="min-h-11 border px-3 font-semibold"
					>
						{t("offline.conflicts.button", { count: conflictCount })}
					</button>
				)}
				{online && count > 0 && (
					<button
						type="button"
						data-queue-retry
						disabled={syncing}
						onClick={() => void syncNow(true)}
						className="min-h-11 min-w-11 border px-3 font-semibold disabled:opacity-50"
					>
						{t(syncing ? "offline.syncing" : "offline.retry")}
					</button>
				)}
			</div>
			{reviewOpen && (
				<Suspense fallback={null}>
					<ConflictReviewDialog onClose={() => setReviewOpen(false)} />
				</Suspense>
			)}
		</>
	);
}

if (import.meta.env.PROD)
	navigator.serviceWorker.register("/sw.js").catch(() => {});
const host = document.createElement("div");
document.body.append(host);
ReactDOM.createRoot(host).render(<StatusIndicator />);
