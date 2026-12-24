// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/lib/toast";
import { HttpError } from "../http";

const m = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), me: vi.fn() }));
vi.mock("../../api/client.ts", () => ({
	authHttp: { get: m.get, post: m.post },
	http: { get: m.me },
}));
let mutation: {
	mutationFn?: () => Promise<unknown>;
	onError?: (e: unknown) => void;
} = {};
vi.mock("@tanstack/react-query", async (orig) => ({
	...(await orig<typeof import("@tanstack/react-query")>()),
	useMutation: (o: typeof mutation) => {
		mutation = o;
		return {};
	},
	useQueryClient: () => ({}),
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
				delete: (k: string) => {
					store.delete(k);
					return req(undefined);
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
const me = {
	data: {
		data: {
			role: "Staf Gudang",
			permissions: ["product.create", "product.update"],
		},
	},
};
const down = () => m.get.mockRejectedValue(new HttpError("Network Error"));
const answer = (status: number) =>
	m.get.mockRejectedValue(
		new HttpError("failed", { status, data: {}, headers: {} }),
	);

async function setup() {
	vi.resetModules();
	const store = installFakeIdb();
	const { meQueryOptions, flushPendingSignOut, useLogoutMutation } =
		await import("./auth");
	// biome-ignore lint/correctness/useHookAtTopLevel: the mocked useMutation only captures the options
	useLogoutMutation();
	const logout = () => mutation.mutationFn?.() as Promise<unknown>;
	const run = () => meQueryOptions().queryFn?.({} as never);
	// Signed in once online: the session lands in the device cache.
	m.get.mockResolvedValue({ data: session });
	m.me.mockResolvedValue(me);
	const user = await run();
	await vi.waitFor(() => expect(store.has("session")).toBe(true));
	return { run, store, user, logout, flush: flushPendingSignOut };
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	vi.mocked(toast.error).mockClear();
	m.get.mockReset();
	m.me.mockReset();
	m.post.mockReset();
	localStorage.clear();
});

describe("meQueryOptions session cache (issue 498)", () => {
	it("PNTC: AUTH-N79 a /me failure other than 401 keeps the session with no permissions", async () => {
		for (const status of [500, 429, 403]) {
			const { run } = await setup();
			m.me.mockRejectedValue(
				new HttpError("failed", { status, data: {}, headers: {} }),
			);
			await expect(run()).resolves.toMatchObject({
				role: "cashier",
				permissions: [],
			});
		}
	});

	it("PNTC: AUTH-N79 a degraded profile is not kept for offline use", async () => {
		const { run } = await setup();
		m.me.mockRejectedValue(
			new HttpError("failed", { status: 500, data: {}, headers: {} }),
		);
		await expect(run()).resolves.toMatchObject({ permissions: [] });
		await new Promise((r) => setTimeout(r, 20));
		down();
		await expect(run()).resolves.toMatchObject({
			permissions: ["product.create", "product.update"],
		});
	});

	it("PNTC: AUTH-N79 a 401 from /me still signs the user out", async () => {
		const { run } = await setup();
		m.me.mockRejectedValue(
			new HttpError("failed", { status: 401, data: {}, headers: {} }),
		);
		await expect(run()).rejects.toMatchObject({ response: { status: 401 } });
	});

	it("asks /me and get-session at the same time", async () => {
		const { run } = await setup();
		let release: (v: unknown) => void = () => {};
		m.get.mockReset();
		m.me.mockReset();
		m.get.mockReturnValue(new Promise((r) => (release = r)));
		m.me.mockResolvedValue(me);
		const pending = run();
		await vi.waitFor(() => expect(m.me).toHaveBeenCalledTimes(1));
		release({ data: session });
		await expect(pending).resolves.toMatchObject({ role: "Staf Gudang" });
	});

	it("takes role name and permissions from /me, and serves them offline", async () => {
		const { run, user } = await setup();
		expect(user).toMatchObject({
			role: "Staf Gudang",
			permissions: ["product.create", "product.update"],
		});
		down();
		await expect(run()).resolves.toEqual(user);
	});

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

	it("PNTC: OFFL-N16 a real 401 answer from get-session clears the device cache", async () => {
		const { run, store } = await setup();
		answer(401);
		await expect(run()).rejects.toMatchObject({ response: { status: 401 } });
		expect(store.size).toBe(0);
	});

	it("PNTC: OFFL-N18 a session stored longer than the 24 h limit is not served offline and is deleted", async () => {
		const { run, store } = await setup();
		const entry = store.get("session") as { at: number };
		entry.at = Date.now() - 25 * 60 * 60 * 1000;
		down();
		await expect(run()).rejects.toBeInstanceOf(HttpError);
		await vi.waitFor(() => expect(store.has("session")).toBe(false));
	});

	it("PNTC: OFFL-N20 a failed sign-out leaves a marker; get-session is not asked or served until /sign-out lands", async () => {
		const { run, store, logout, flush } = await setup();
		m.post.mockRejectedValue(new HttpError("Network Error"));
		await expect(logout()).rejects.toBeInstanceOf(HttpError);
		expect(localStorage.getItem("pendingSignOut")).toBe("1");

		// Still offline: the cached session must not be served as a signed-in user.
		m.get.mockReset();
		await expect(run()).rejects.toMatchObject({ response: { status: 401 } });
		expect(m.get).not.toHaveBeenCalled();
		expect(store.size).toBe(0);

		// Online again: one /sign-out, marker gone, then get-session decides.
		m.post.mockReset();
		m.post.mockResolvedValue({ data: { success: true } });
		m.get.mockResolvedValue({ data: null });
		await expect(run()).rejects.toMatchObject({ response: { status: 401 } });
		expect(m.post).toHaveBeenCalledTimes(1);
		expect(localStorage.getItem("pendingSignOut")).toBeNull();
		expect(await flush()).toBe(true);
		expect(m.post).toHaveBeenCalledTimes(1);
	});

	it("PNTC: OFFL-N20 the online event retries /sign-out; a 401 answer also clears the marker", async () => {
		const { flush } = await setup();
		localStorage.setItem("pendingSignOut", "1");
		m.post.mockRejectedValue(new HttpError("Network Error"));
		await expect(flush()).resolves.toBe(false);
		expect(localStorage.getItem("pendingSignOut")).toBe("1");

		m.post.mockRejectedValue(
			new HttpError("x", { status: 401, data: {}, headers: {} }),
		);
		dispatchEvent(new Event("online"));
		await vi.waitFor(() =>
			expect(localStorage.getItem("pendingSignOut")).toBeNull(),
		);
	});
});

describe("logout without an answer (issue 546)", () => {
	it("PNTC: OFFL-P09 /sign-out gives up after 5 s, leaves the marker, and shows no error toast", async () => {
		const { logout } = await setup();
		// resetModules gave auth.ts a fresh HttpError class: isNetworkError needs the same one.
		const { HttpError } = await import("../http");
		const timeout = vi.spyOn(AbortSignal, "timeout");
		m.post.mockRejectedValue(new HttpError("Network Error"));
		const err = await logout().catch((e) => e);
		expect(timeout).toHaveBeenCalledWith(5000);
		expect(m.post.mock.calls[0][2].signal).toBeInstanceOf(AbortSignal);
		expect(localStorage.getItem("pendingSignOut")).toBe("1");
		mutation.onError?.(err);
		expect(toast.error).not.toHaveBeenCalled();
	});

	it("PNTC: OFFL-P09 a pending sign-out that never answers is cut after 5 s: the loader gets a 401 and the marker stays", async () => {
		const { run } = await setup();
		localStorage.setItem("pendingSignOut", "1");
		const ctrl = new AbortController();
		const timeout = vi
			.spyOn(AbortSignal, "timeout")
			.mockReturnValue(ctrl.signal);
		// Lie-fi: no answer until the signal aborts.
		m.post.mockImplementation(
			(_u: string, _b: unknown, cfg?: { signal?: AbortSignal }) =>
				new Promise((_, reject) =>
					cfg?.signal?.addEventListener("abort", () =>
						reject(new HttpError("Network Error")),
					),
				),
		);
		const loader = Promise.resolve(run());
		const settled = vi.fn();
		void loader.catch(settled);
		await vi.waitFor(() => expect(m.post).toHaveBeenCalledTimes(1));
		expect(timeout).toHaveBeenCalledWith(5000);
		expect(settled).not.toHaveBeenCalled();

		ctrl.abort();
		await expect(loader).rejects.toMatchObject({ response: { status: 401 } });
		expect(localStorage.getItem("pendingSignOut")).toBe("1");
	});

	it("PNTC: OFFL-N24 a 200 text/html /sign-out (captive portal) keeps the marker and is no answer", async () => {
		const { logout, flush } = await setup();
		const { HttpError } = await import("../http");
		m.post.mockResolvedValue({ data: "<html>portal</html>" });
		const err = await logout().catch((e) => e);
		expect(err).toBeInstanceOf(HttpError);
		expect(localStorage.getItem("pendingSignOut")).toBe("1");
		mutation.onError?.(err);
		expect(toast.error).not.toHaveBeenCalled();

		// The retry sees the same portal: still pending, not "signed out".
		await expect(flush()).resolves.toBe(false);
		expect(localStorage.getItem("pendingSignOut")).toBe("1");

		m.post.mockResolvedValue({ data: { success: true } });
		await expect(flush()).resolves.toBe(true);
		expect(localStorage.getItem("pendingSignOut")).toBeNull();
	});

	it("PNTC: OFFL-N22 a server error on /sign-out still shows the error toast", async () => {
		await setup();
		const { HttpError } = await import("../http");
		mutation.onError?.(
			new HttpError("x", { status: 500, data: { error: "boom" }, headers: {} }),
		);
		expect(toast.error).toHaveBeenCalledTimes(1);
	});
});
