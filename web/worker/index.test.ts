import { expect, it } from "vitest";
import worker from "./index";

const env = {
	API: { fetch: async () => new Response("api") },
	ASSETS: {
		fetch: async () =>
			new Response("sw", { headers: { "Cache-Control": "max-age=3600" } }),
	},
};

it("OFFL-N03 serves /sw.js with Cache-Control: no-cache, other assets untouched", async () => {
	const sw = await worker.fetch(new Request("https://x.test/sw.js"), env);
	expect(sw.headers.get("Cache-Control")).toBe("no-cache");
	expect(await sw.text()).toBe("sw");
	const other = await worker.fetch(new Request("https://x.test/a.js"), env);
	expect(other.headers.get("Cache-Control")).toBe("max-age=3600");
});
