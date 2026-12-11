import { describe, expect, it } from "vitest";
import { productFormSchema } from "./formSchema";

const schema = productFormSchema({ name: "Nama wajib", category: "Pilih" });
const ok = { name: "Kopi", categoryIds: [1], price: 1, costPrice: 0, stock: 0 };

describe("productFormSchema", () => {
	it("empty name yields exactly one message: the i18n text", () => {
		const r = schema.safeParse({ ...ok, name: "" });
		expect(r.success).toBe(false);
		expect(r.error?.issues.map((i) => i.message)).toEqual(["Nama wajib"]);
	});

	it("rejects missing category and negative values, accepts valid input", () => {
		expect(schema.safeParse({ ...ok, categoryIds: [] }).success).toBe(false);
		expect(schema.safeParse({ ...ok, price: -1 }).success).toBe(false);
		expect(schema.safeParse(ok).success).toBe(true);
	});
});
