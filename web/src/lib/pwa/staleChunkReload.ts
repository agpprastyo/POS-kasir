const RELOAD_KEY = "lokakas:chunk-reloaded";

export function tryReloadOnceForStaleChunk(
	storage: Pick<Storage, "getItem" | "setItem"> = window.sessionStorage,
	reload: () => void = () => window.location.reload(),
): boolean {
	try {
		if (storage.getItem(RELOAD_KEY) === "1") {
			return false;
		}
		storage.setItem(RELOAD_KEY, "1");
	} catch {
		// If storage is unavailable (private mode/quota), skip auto-reload to avoid loops.
		return false;
	}
	reload();
	return true;
}

export function initStaleChunkReload(win: Window = window): () => void {
	const handler = (event: Event) => {
		event.preventDefault();
		tryReloadOnceForStaleChunk(win.sessionStorage, () => win.location.reload());
	};
	win.addEventListener("vite:preloadError", handler);
	return () => {
		win.removeEventListener("vite:preloadError", handler);
	};
}
