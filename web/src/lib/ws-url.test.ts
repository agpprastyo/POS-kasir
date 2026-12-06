import { describe, expect, it } from "vitest";
import { buildWsUrl } from "@/lib/ws-url";

describe("buildWsUrl", () => {
	it("relative base on https origin -> wss, same origin", () => {
		expect(
			buildWsUrl("/api/v1", "https://staging-app-kasir.agprastyo.com"),
		).toBe("wss://staging-app-kasir.agprastyo.com/api/v1/ws");
	});
	it("relative base on http origin -> ws", () => {
		expect(buildWsUrl("/api/v1", "http://localhost:5173")).toBe(
			"ws://localhost:5173/api/v1/ws",
		);
	});
	it("absolute http base -> ws, https base -> wss", () => {
		expect(buildWsUrl("http://api.test/api/v1", "https://x.test")).toBe(
			"ws://api.test/api/v1/ws",
		);
		expect(buildWsUrl("https://api.test/api/v1/", "http://x.test")).toBe(
			"wss://api.test/api/v1/ws",
		);
	});
	it("unset/empty base uses /api/v1 of current origin, never localhost:8080", () => {
		for (const base of [undefined, ""]) {
			const u = buildWsUrl(base, "https://app.test");
			expect(u).toBe("wss://app.test/api/v1/ws");
			expect(u).not.toContain("8080");
		}
	});
});
