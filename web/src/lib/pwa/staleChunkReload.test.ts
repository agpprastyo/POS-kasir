import { describe, expect, it, vi } from "vitest";
import { tryReloadOnceForStaleChunk } from "./staleChunkReload";

function createMemoryStorage() {
	const map = new Map<string, string>();
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => {
			map.set(k, v);
		},
	};
}

describe("staleChunkReload", () => {
	it("reloads once and skips subsequent errors to avoid infinite loops", () => {
		const storage = createMemoryStorage();
		const reload = vi.fn();

		expect(tryReloadOnceForStaleChunk(storage, reload)).toBe(true);
		expect(reload).toHaveBeenCalledTimes(1);

		expect(tryReloadOnceForStaleChunk(storage, reload)).toBe(false);
		expect(reload).toHaveBeenCalledTimes(1);
	});

	it("does not reload when sessionStorage throws", () => {
		const storage = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
		};
		const reload = vi.fn();

		expect(tryReloadOnceForStaleChunk(storage, reload)).toBe(false);
		expect(reload).not.toHaveBeenCalled();
	});
});
