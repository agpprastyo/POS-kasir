import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../http";

const m = vi.hoisted(() => ({
	customersGet: vi.fn(),
	customersIdGet: vi.fn(),
	store: new Map<string, unknown>(),
}));

vi.mock("../../api/client.ts", () => ({
	customersApi: {
		customersGet: m.customersGet,
		customersIdGet: m.customersIdGet,
	},
	http: {},
}));
vi.mock("@/lib/auth/rbac", () => ({ useRBAC: () => ({}) }));
vi.mock("@/lib/i18n", () => ({ default: { t: (k: string) => k } }));
// Same contract as the real cache: success stores, a failure without a server answer reads back.
vi.mock("@/offline/catalog-cache", () => ({
	readCatalog: async (k: string) => m.store.get(k),
	withCatalogCache: async (k: string, fn: () => Promise<unknown>) => {
		try {
			const v = await fn();
			m.store.set(k, v);
			return v;
		} catch (e) {
			if ((e as { response?: unknown }).response || !m.store.has(k)) throw e;
			return m.store.get(k);
		}
	},
}));

import {
	CUSTOMER_PICKER_LIMIT,
	customerDetailQueryOptions,
	customerSearchQueryOptions,
	customersListQueryOptions,
} from "./customers";

const row = (id: string, name: string, phone: string | null = null) => ({
	id,
	name,
	phone,
	email: null,
	address: null,
	points: 0,
	createdAt: "2026-01-01T00:00:00Z",
	updatedAt: "2026-01-01T00:00:00Z",
});
const ok = (data: unknown) => ({
	data: { success: true, message: "ok", data },
});
const down = () => new HttpError("Network Error");
const fetchQ = (o: never): Promise<{ id: string; name: string }[]> =>
	new QueryClient().fetchQuery(o);
const names = (r: { name: string }[]) => r.map((c) => c.name);

beforeEach(() => {
	vi.resetAllMocks();
	m.store.clear();
});

describe("customer picker queries", () => {
	it("PNTC: CPICK-P01 sends q and the picker limit, never the full list", async () => {
		m.customersGet.mockResolvedValue(ok([row("c-1", "Budi", "0871")]));
		const r = await fetchQ(customerSearchQueryOptions(" 087 ") as never);
		expect(names(r)).toEqual(["Budi"]);
		expect(m.customersGet).toHaveBeenCalledWith({
			q: "087",
			limit: CUSTOMER_PICKER_LIMIT,
		});
	});

	it("PNTC: CPICK-N02 a 1-char term sends no q (recent list)", async () => {
		m.customersGet.mockResolvedValue(ok([row("c-1", "Budi")]));
		await fetchQ(customerSearchQueryOptions("a") as never);
		expect(m.customersGet).toHaveBeenCalledWith({
			q: undefined,
			limit: CUSTOMER_PICKER_LIMIT,
		});
	});

	it("PNTC: CPICK-P04 offline search filters the cached recent set and the selected one", async () => {
		m.customersGet.mockResolvedValueOnce(
			ok([row("c-1", "Budi"), row("c-2", "Sari", "0899")]),
		);
		await fetchQ(customerSearchQueryOptions("") as never);
		m.customersIdGet.mockResolvedValueOnce(ok(row("c-9", "Bunga")));
		await fetchQ(customerDetailQueryOptions("c-9") as never);

		m.customersGet.mockRejectedValue(down());
		expect(
			names(await fetchQ(customerSearchQueryOptions("bu") as never)),
		).toEqual(["Budi", "Bunga"]);
		expect(
			names(await fetchQ(customerSearchQueryOptions("0899") as never)),
		).toEqual(["Sari"]);
		expect(await fetchQ(customerSearchQueryOptions("zzzz") as never)).toEqual(
			[],
		);
	});

	it("PNTC: CPICK-N03 only the recent list and the selected customer are stored", async () => {
		m.customersGet.mockResolvedValue(ok([row("c-1", "Budi")]));
		await fetchQ(customerSearchQueryOptions("bud") as never);
		expect([...m.store.keys()]).toEqual([]);
		await fetchQ(customerSearchQueryOptions("") as never);
		expect([...m.store.keys()]).toEqual(["customers-recent"]);
		expect(m.store.get("customers-recent")).toHaveLength(1);
	});

	it("PNTC: CPICK-N04 a server answer is never masked with cached rows", async () => {
		m.customersGet.mockResolvedValueOnce(ok([row("c-1", "Budi")]));
		await fetchQ(customerSearchQueryOptions("") as never);
		m.customersGet.mockRejectedValue(
			new HttpError("500", { status: 500 } as never),
		);
		await expect(
			fetchQ(customerSearchQueryOptions("bu") as never),
		).rejects.toThrow("500");
	});

	it("PNTC: CPICK-P02 selected customer is fetched by id, offline falls back to the recent list", async () => {
		m.customersGet.mockResolvedValueOnce(ok([row("c-1", "Budi")]));
		await fetchQ(customerSearchQueryOptions("") as never);
		m.customersIdGet.mockRejectedValue(down());
		const c = await new QueryClient().fetchQuery(
			customerDetailQueryOptions("c-1") as never,
		);
		expect(c).toMatchObject({ id: "c-1", name: "Budi" });
		await expect(
			new QueryClient().fetchQuery(customerDetailQueryOptions("c-x") as never),
		).rejects.toThrow("Network Error");
	});

	it("PNTC: CPICK-N03 picker and management page keep separate device cache entries", async () => {
		const full = [row("c-1", "Budi"), row("c-2", "Sari"), row("c-3", "Dewi")];
		m.customersGet.mockResolvedValueOnce(ok(full));
		await new QueryClient().fetchQuery(customersListQueryOptions() as never);
		expect(m.store.get("customers")).toEqual(full);

		m.customersGet.mockResolvedValueOnce(ok([full[0]]));
		await fetchQ(customerSearchQueryOptions("") as never);
		// Raw rows of the full list survive; the picker wrote its own views.
		expect(m.store.get("customers")).toEqual(full);
		expect(m.store.get("customers-recent")).toMatchObject([{ id: "c-1" }]);

		// And the other way round: the management page does not clobber the picker's set.
		m.customersGet.mockResolvedValueOnce(ok(full));
		await new QueryClient().fetchQuery(customersListQueryOptions() as never);
		expect(m.store.get("customers-recent")).toHaveLength(1);

		// Offline picker search sees only its own recent set, not the full list.
		m.customersGet.mockRejectedValue(down());
		expect(
			names(await fetchQ(customerSearchQueryOptions("sa") as never)),
		).toEqual([]);
	});
});
