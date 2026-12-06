// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	MAX_RECONNECT_ATTEMPTS,
	STABLE_CONNECTION_MS,
	useAppWebSocket,
} from "@/hooks/useAppWebSocket";

class FakeWS {
	static instances: FakeWS[] = [];
	// biome-ignore lint/suspicious/noExplicitAny: test stub
	onopen: any;
	// biome-ignore lint/suspicious/noExplicitAny: test stub
	onclose: any;
	// biome-ignore lint/suspicious/noExplicitAny: test stub
	onmessage: any;
	// biome-ignore lint/suspicious/noExplicitAny: test stub
	onerror: any;
	closed = false;
	constructor(public url: string) {
		FakeWS.instances.push(this);
	}
	close() {
		this.closed = true;
	}
	fail(code = 1006) {
		this.onclose?.({ code });
	}
}

beforeEach(() => {
	FakeWS.instances = [];
	vi.useFakeTimers();
	vi.stubGlobal("WebSocket", FakeWS);
	vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("useAppWebSocket", () => {
	it("connects to same-origin /api/v1/ws, never localhost:8080", () => {
		renderHook(() => useAppWebSocket(() => {}));
		expect(FakeWS.instances[0].url).toMatch(/\/api\/v1\/ws$/);
		expect(FakeWS.instances[0].url).not.toContain("8080");
	});

	it("backs off exponentially and stops after the max attempts", () => {
		renderHook(() => useAppWebSocket(() => {}));
		const delays = [1000, 2000, 4000, 8000, 16000, 30000];
		for (let i = 0; i < MAX_RECONNECT_ATTEMPTS; i++) {
			const before = FakeWS.instances.length;
			act(() => FakeWS.instances[before - 1].fail());
			act(() => vi.advanceTimersByTime(delays[i] - 1));
			expect(FakeWS.instances.length).toBe(before);
			act(() => vi.advanceTimersByTime(1));
			expect(FakeWS.instances.length).toBe(before + 1);
		}
		const total = FakeWS.instances.length;
		act(() => FakeWS.instances[total - 1].fail());
		act(() => vi.advanceTimersByTime(120000));
		expect(FakeWS.instances.length).toBe(total);
		expect(console.warn).toHaveBeenCalledTimes(1);
	});

	it("open-then-close immediately does not reset backoff (no endless 1s loop)", () => {
		renderHook(() => useAppWebSocket(() => {}));
		for (let i = 0; i < MAX_RECONNECT_ATTEMPTS; i++) {
			const ws = FakeWS.instances[FakeWS.instances.length - 1];
			act(() => ws.onopen());
			act(() => ws.fail());
			act(() => vi.advanceTimersByTime(30000));
		}
		const total = FakeWS.instances.length;
		act(() => FakeWS.instances[total - 1].onopen());
		act(() => FakeWS.instances[total - 1].fail());
		act(() => vi.advanceTimersByTime(60000));
		expect(FakeWS.instances.length).toBe(total);
	});

	it("resets backoff after a stable connection", () => {
		renderHook(() => useAppWebSocket(() => {}));
		act(() => FakeWS.instances[0].fail());
		act(() => vi.advanceTimersByTime(1000));
		const ws = FakeWS.instances[1];
		act(() => ws.onopen());
		act(() => vi.advanceTimersByTime(STABLE_CONNECTION_MS));
		act(() => ws.fail());
		act(() => vi.advanceTimersByTime(1000));
		expect(FakeWS.instances.length).toBe(3);
	});

	it("does not reconnect on auth close codes", () => {
		renderHook(() => useAppWebSocket(() => {}));
		act(() => FakeWS.instances[0].fail(1008));
		act(() => vi.advanceTimersByTime(120000));
		expect(FakeWS.instances.length).toBe(1);
	});

	it("cleans up on unmount: closes socket, cancels pending reconnect", () => {
		const { unmount } = renderHook(() => useAppWebSocket(() => {}));
		act(() => FakeWS.instances[0].fail());
		unmount();
		act(() => vi.advanceTimersByTime(120000));
		expect(FakeWS.instances.length).toBe(1);

		const second = renderHook(() => useAppWebSocket(() => {}));
		const ws = FakeWS.instances[1];
		second.unmount();
		expect(ws.closed).toBe(true);
		expect(ws.onclose).toBeNull();
	});

	it("delivers parsed messages and survives bad JSON", () => {
		const onMessage = vi.fn();
		vi.spyOn(console, "error").mockImplementation(() => {});
		renderHook(() => useAppWebSocket(onMessage));
		const ws = FakeWS.instances[0];
		act(() => ws.onmessage({ data: JSON.stringify({ type: "order:paid" }) }));
		act(() => ws.onmessage({ data: "not json" }));
		expect(onMessage).toHaveBeenCalledTimes(1);
	});
});
