import { afterEach, describe, expect, it, vi } from "vitest";
import { createHttp, HttpError } from "./http";

const reply = (body = "{}", status = 200) => new Response(body, { status });
const mock = (r: Response | Error = reply()) =>
	vi
		.spyOn(globalThis, "fetch")
		.mockImplementation(() =>
			r instanceof Error ? Promise.reject(r) : Promise.resolve(r),
		);
const urlOf = (f: ReturnType<typeof mock>) => String(f.mock.calls[0][0]);

afterEach(() => vi.restoreAllMocks());

describe("http params", () => {
	const http = createHttp("/api/");
	it("serializes arrays as k[]=v like axios", async () => {
		const f = mock();
		await http.get("/x", { params: { id: [1, 2], q: "a b" } });
		expect(decodeURIComponent(urlOf(f))).toBe("/api/x?id[]=1&id[]=2&q=a+b");
	});
	it("serializes Dates as ISO strings", async () => {
		const f = mock();
		await http.get("/x", { params: { d: new Date("2026-01-02T03:04:05Z") } });
		expect(decodeURIComponent(urlOf(f))).toBe(
			"/api/x?d=2026-01-02T03:04:05.000Z",
		);
	});
	it("appends with & when the url already has a query", async () => {
		const f = mock();
		await http.get("/x?a=1", { params: { b: 2 } });
		expect(urlOf(f)).toBe("/api/x?a=1&b=2");
	});
	it("skips null/undefined and leaves the url alone without params", async () => {
		const f = mock();
		await http.get("/x?a=1", { params: { b: undefined, c: null } });
		expect(urlOf(f)).toBe("/api/x?a=1");
	});
});

describe("http errors", () => {
	const http = createHttp("/api");
	it("wraps a mid-body res.text() failure into HttpError and calls onError", async () => {
		const res = reply();
		vi.spyOn(res, "text").mockRejectedValue(new TypeError("terminated"));
		mock(res);
		const onError = vi.fn();
		const err = await createHttp("/api", onError)
			.get("/x")
			.catch((e) => e);
		expect(err).toBeInstanceOf(HttpError);
		expect(err.message).toBe("Network Error");
		expect(onError).toHaveBeenCalledWith(err);
	});
	it("wraps fetch rejection into HttpError", async () => {
		mock(new TypeError("fail"));
		await expect(http.get("/x")).rejects.toBeInstanceOf(HttpError);
	});
	it("rejects non-2xx with response data", async () => {
		mock(reply('{"m":1}', 500));
		const err = await http.get("/x").catch((e) => e);
		expect(err.response).toMatchObject({ status: 500, data: { m: 1 } });
	});
});
