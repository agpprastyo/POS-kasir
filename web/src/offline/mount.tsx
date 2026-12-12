import { useSyncExternalStore } from "react";
import ReactDOM from "react-dom/client";
import { useTranslation } from "react-i18next";

const subscribe = (cb: () => void) => {
	addEventListener("online", cb);
	addEventListener("offline", cb);
	return () => {
		removeEventListener("online", cb);
		removeEventListener("offline", cb);
	};
};

// ponytail: shown only while offline; add a "back online" notice when the queue stage (#244) needs it.
function OfflineIndicator() {
	const { t } = useTranslation();
	const online = useSyncExternalStore(subscribe, () => navigator.onLine);
	return online ? null : (
		<span
			role="status"
			data-offline-indicator
			className="fixed bottom-4 left-4 z-50 bg-brand px-3 py-1 text-sm font-semibold text-on-brand"
		>
			{t("offline.badge")}
		</span>
	);
}

if (import.meta.env.PROD)
	navigator.serviceWorker.register("/sw.js").catch(() => {});
const host = document.createElement("div");
document.body.append(host);
ReactDOM.createRoot(host).render(<OfflineIndicator />);
