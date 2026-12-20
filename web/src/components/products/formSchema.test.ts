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

// PNTC: PROD-N26
describe("productFormSchema barcode/sku", () => {
	it("rejects 65 chars, accepts 64, trims, empty becomes null", () => {
		expect(schema.safeParse({ ...ok, barcode: "9".repeat(65) }).success).toBe(
			false,
		);
		expect(schema.safeParse({ ...ok, sku: "9".repeat(64) }).success).toBe(true);
		const r = schema.safeParse({ ...ok, barcode: "  ", sku: " A " });
		expect(r.data).toMatchObject({ barcode: null, sku: "A" });
	});
});
