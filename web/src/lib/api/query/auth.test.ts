// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../http";

const m = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../../api/client.ts", () => ({
	authAxiosInstance: { get: m.get, post: vi.fn() },
}));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

// Minimal in-memory IndexedDB (open/get/put/clear), as in catalog-cache.test.ts.
function installFakeIdb() {
	const store = new Map<string, unknown>();
	const req = (result: unknown) => {
		const r = {
			result,
			onsuccess: null as (() => void) | null,
			onerror: null,
			onupgradeneeded: null as (() => void) | null,
		};
		queueMicrotask(() => r.onsuccess?.());
		return r;
	};
	const db = {
		createObjectStore: () => ({}),
		transaction: () => ({
			objectStore: () => ({
				get: (k: string) => req(store.get(k)),
				put: (v: { key: string }) => {
					store.set(v.key, v);
					return req(v.key);
				},
				clear: () => {
					store.clear();
					return req(undefined);
				},
			}),
		}),
	};
	vi.stubGlobal("indexedDB", {
		open: () => {
			const r = req(db);
			queueMicrotask(() => r.onupgradeneeded?.());
			return r;
		},
	});
	return store;
}

const session = {
	user: { id: "u-1", email: "c@x.id", name: "Cashier", role: "cashier" },
};
const down = () => m.get.mockRejectedValue(new HttpError("Network Error"));
const answer = (status: number) =>
	m.get.mockRejectedValue(
		new HttpError("failed", { status, data: {}, headers: {} }),
	);

async function setup() {
	vi.resetModules();
	const store = installFakeIdb();
	const { meQueryOptions } = await import("./auth");
	const run = () => meQueryOptions().queryFn?.({} as never);
	// Signed in once online: the session lands in the device cache.
	m.get.mockResolvedValue({ data: session });
	const user = await run();
	await vi.waitFor(() => expect(store.has("session")).toBe(true));
	return { run, store, user };
}

afterEach(() => {
	vi.unstubAllGlobals();
	m.get.mockReset();
});

describe("meQueryOptions session cache (issue 498)", () => {
	it("PNTC: OFFL-P08 network failure serves the stored session user", async () => {
		const { run, user } = await setup();
		down();
		await expect(run()).resolves.toEqual(user);
	});

	it("PNTC: OFFL-N17 200 non-JSON (captive portal) is no answer: cache served and kept", async () => {
		const { run, store, user } = await setup();
		m.get.mockResolvedValue({ data: "<html>Login to Wi-Fi</html>" });
		await expect(run()).resolves.toEqual(user);
		expect(store.has("session")).toBe(true);
	});

	it("PNTC: OFFL-N16 200 JSON without a user is a 401 and clears the device cache", async () => {
		for (const body of [null, {}]) {
			const { run, store } = await setup();
			m.get.mockResolvedValue({ data: body });
			await expect(run()).rejects.toMatchObject({
				response: { status: 401 },
			});
			expect(store.size).toBe(0);
		}
	});

	it("PNTC: OFFL-N16 403 and 5xx are never served from cache and do not clear it", async () => {
		for (const status of [403, 500, 502]) {
			const { run, store } = await setup();
			answer(status);
			await expect(run()).rejects.toMatchObject({ response: { status } });
			expect(store.has("session")).toBe(true);
		}
	});

	it("PNTC: OFFL-N18 a session stored longer than the 24 h limit is not served offline", async () => {
		const { run, store } = await setup();
		const entry = store.get("session") as { at: number };
		entry.at = Date.now() - 25 * 60 * 60 * 1000;
		down();
		await expect(run()).rejects.toBeInstanceOf(HttpError);
	});
});
