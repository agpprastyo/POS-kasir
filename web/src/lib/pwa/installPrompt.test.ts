import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type BeforeInstallPromptEvent,
	canPromptInstall,
	initInstallPrompt,
	isStandaloneMode,
	promptInstall,
	resetInstallPromptForTest,
	subscribeInstallPrompt,
} from "./installPrompt";

describe("installPrompt", () => {
	afterEach(() => {
		resetInstallPromptForTest();
	});

	it("returns false for isStandaloneMode when not standalone", () => {
		const fakeWin = {
			navigator: {},
			matchMedia: vi.fn().mockReturnValue({ matches: false }),
		} as unknown as Window;
		expect(isStandaloneMode(fakeWin)).toBe(false);
	});

	it("returns true for isStandaloneMode on iOS standalone or display-mode standalone", () => {
		const iosWin = {
			navigator: { standalone: true },
			matchMedia: vi.fn().mockReturnValue({ matches: false }),
		} as unknown as Window;
		expect(isStandaloneMode(iosWin)).toBe(true);

		const pwaWin = {
			navigator: {},
			matchMedia: vi.fn().mockReturnValue({ matches: true }),
		} as unknown as Window;
		expect(isStandaloneMode(pwaWin)).toBe(true);
	});

	it("captures beforeinstallprompt and resolves userChoice on promptInstall", async () => {
		const target = new EventTarget();
		const fakeWin = target as unknown as Window;
		const cleanup = initInstallPrompt(fakeWin);

		const seen: boolean[] = [];
		subscribeInstallPrompt((v) => seen.push(v));
		expect(canPromptInstall()).toBe(false);
		expect(seen).toEqual([false]);

		const event = Object.assign(new Event("beforeinstallprompt"), {
			prompt: vi.fn().mockResolvedValue(undefined),
			userChoice: Promise.resolve({
				outcome: "accepted" as const,
				platform: "web",
			}),
		}) as BeforeInstallPromptEvent;
		event.preventDefault = vi.fn();

		target.dispatchEvent(event);
		expect(event.preventDefault).toHaveBeenCalledTimes(1);
		expect(canPromptInstall()).toBe(true);
		expect(seen).toEqual([false, true]);

		const outcome = await promptInstall();
		expect(outcome).toBe("accepted");
		expect(event.prompt).toHaveBeenCalledTimes(1);
		expect(canPromptInstall()).toBe(false);
		expect(seen).toEqual([false, true, false]);

		expect(await promptInstall()).toBe("unavailable");
		cleanup();
	});

	it("clears deferred prompt on appinstalled", () => {
		const target = new EventTarget();
		const fakeWin = target as unknown as Window;
		const cleanup = initInstallPrompt(fakeWin);

		const event = Object.assign(new Event("beforeinstallprompt"), {
			prompt: vi.fn().mockResolvedValue(undefined),
			userChoice: Promise.resolve({
				outcome: "dismissed" as const,
				platform: "web",
			}),
		}) as BeforeInstallPromptEvent;
		event.preventDefault = vi.fn();

		target.dispatchEvent(event);
		expect(canPromptInstall()).toBe(true);

		target.dispatchEvent(new Event("appinstalled"));
		expect(canPromptInstall()).toBe(false);
		cleanup();
	});
});
