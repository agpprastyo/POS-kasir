import { describe, expect, it } from "vitest";
import { categoryFormSchema } from "./categoryFormSchema";

const schema = categoryFormSchema({ name: "Nama kategori wajib diisi" });

describe("categoryFormSchema", () => {
	// PNTC: PROD-N11
	it("empty name yields exactly one message: the i18n text", () => {
		const r = schema.safeParse({ name: "", description: "" });
		expect(r.success).toBe(false);
		expect(r.error?.issues.map((i) => i.message)).toEqual([
			"Nama kategori wajib diisi",
		]);
	});

	it("accepts a valid name", () => {
		expect(schema.safeParse({ name: "Minuman", description: "" }).success).toBe(
			true,
		);
	});
});
