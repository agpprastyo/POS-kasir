export interface BeforeInstallPromptEvent extends Event {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type InstallListener = (canInstall: boolean) => void;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<InstallListener>();
let initialized = false;

function notifyListeners(): void {
	const available = deferredPrompt !== null;
	for (const listener of listeners) {
		listener(available);
	}
}

export function isStandaloneMode(win: Window = window): boolean {
	const nav = win.navigator as Navigator & { standalone?: boolean };
	if (nav.standalone === true) return true;
	return win.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
}

export function initInstallPrompt(win: Window = window): () => void {
	if (initialized) return () => {};
	initialized = true;

	const onBeforeInstall = (event: Event) => {
		event.preventDefault();
		deferredPrompt = event as BeforeInstallPromptEvent;
		notifyListeners();
	};

	const onAppInstalled = () => {
		deferredPrompt = null;
		notifyListeners();
	};

	win.addEventListener("beforeinstallprompt", onBeforeInstall);
	win.addEventListener("appinstalled", onAppInstalled);

	return () => {
		win.removeEventListener("beforeinstallprompt", onBeforeInstall);
		win.removeEventListener("appinstalled", onAppInstalled);
		initialized = false;
	};
}

export function canPromptInstall(): boolean {
	return deferredPrompt !== null;
}

export function subscribeInstallPrompt(listener: InstallListener): () => void {
	listeners.add(listener);
	listener(deferredPrompt !== null);
	return () => {
		listeners.delete(listener);
	};
}

export async function promptInstall(): Promise<
	"accepted" | "dismissed" | "unavailable"
> {
	if (!deferredPrompt) return "unavailable";
	const promptEvent = deferredPrompt;
	deferredPrompt = null;
	notifyListeners();
	await promptEvent.prompt();
	const choice = await promptEvent.userChoice;
	return choice.outcome;
}

export function resetInstallPromptForTest(): void {
	deferredPrompt = null;
	listeners.clear();
	initialized = false;
}
