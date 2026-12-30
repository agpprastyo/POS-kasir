import { describe, expect, it, vi } from "vitest";
import {
	createEmptyDisplaySnapshot,
	publishCustomerDisplay,
	subscribeCustomerDisplay,
} from "./customer-display";

describe("customer-display channel", () => {
	it("creates an empty idle snapshot", () => {
		const snap = createEmptyDisplaySnapshot();
		expect(snap.items).toEqual([]);
		expect(snap.total).toBe(0);
		expect(snap.status).toBe("idle");
	});

	it("returns false / no-op when BroadcastChannel is unavailable", () => {
		vi.stubGlobal("BroadcastChannel", undefined);
		expect(publishCustomerDisplay(createEmptyDisplaySnapshot())).toBe(false);
		const unsub = subscribeCustomerDisplay(() => {});
		expect(() => unsub()).not.toThrow();
		vi.unstubAllGlobals();
	});

	it("publishes and receives snapshots via BroadcastChannel", () => {
		const listeners = new Set<(e: MessageEvent) => void>();
		class MockChannel {
			postMessage(data: unknown) {
				for (const listener of listeners) {
					listener({ data } as MessageEvent);
				}
			}
			addEventListener(_type: string, cb: (e: MessageEvent) => void) {
				listeners.add(cb);
			}
			removeEventListener(_type: string, cb: (e: MessageEvent) => void) {
				listeners.delete(cb);
			}
			close() {}
		}
		vi.stubGlobal("BroadcastChannel", MockChannel);
		const received: unknown[] = [];
		const unsub = subscribeCustomerDisplay((s) => received.push(s));
		const snap = {
			items: [
				{ name: "Kopi", quantity: 2, unitPrice: 15000, lineTotal: 30000 },
			],
			subtotal: 30000,
			discount: 0,
			total: 30000,
			status: "active" as const,
			updatedAt: 123,
		};
		expect(publishCustomerDisplay(snap)).toBe(true);
		expect(received).toEqual([snap]);
		unsub();
		vi.unstubAllGlobals();
	});
});
