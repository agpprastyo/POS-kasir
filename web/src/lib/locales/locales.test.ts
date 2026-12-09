import { describe, expect, it } from "vitest";
import en from "./en.json";
import id from "./id.json";

const keys = (o: object, p = ""): string[] =>
	Object.entries(o).flatMap(([k, v]) =>
		typeof v === "object" && v !== null ? keys(v, `${p}${k}.`) : [`${p}${k}`],
	);

describe("locales", () => {
	it("id.json and en.json have identical key sets", () => {
		const a = new Set(keys(id));
		const b = new Set(keys(en));
		expect([...a].filter((k) => !b.has(k))).toEqual([]);
		expect([...b].filter((k) => !a.has(k))).toEqual([]);
	});
});
