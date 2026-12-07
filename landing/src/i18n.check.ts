// Run: bun src/i18n.check.ts. Fails when id and en differ in shape or hold empty text.
import { dict } from "./i18n.ts";

const shape = (v: unknown): unknown =>
	Array.isArray(v)
		? v.map(shape)
		: v && typeof v === "object"
			? Object.fromEntries(
					Object.entries(v)
						.sort(([a], [b]) => a.localeCompare(b))
						.map(([k, x]) => [k, shape(x)]),
				)
			: typeof v;

if (JSON.stringify(shape(dict.id)) !== JSON.stringify(shape(dict.en)))
	throw new Error("id and en dictionaries differ in keys or value types");

const empty = (v: unknown): boolean =>
	typeof v === "string"
		? v.trim() === ""
		: v && typeof v === "object"
			? Object.values(v).some(empty)
			: false;
if (empty(dict.id) || empty(dict.en))
	throw new Error("empty string in dictionary");
console.log("i18n ok");
