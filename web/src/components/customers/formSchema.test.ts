import { describe, expect, it } from "vitest";
import { customerFormSchema } from "./formSchema";

const schema = customerFormSchema({ name: "Nama wajib", email: "Email salah" });
const ok = { name: "Ani", email: "", phone: "", address: "" };

describe("customerFormSchema", () => {
	it("empty name yields exactly one message: the i18n text", () => {
		const r = schema.safeParse({ ...ok, name: "" });
		expect(r.error?.issues.map((i) => i.message)).toEqual(["Nama wajib"]);
	});

	it("bad email yields exactly one i18n message; empty email is fine", () => {
		const r = schema.safeParse({ ...ok, email: "nope" });
		expect(r.error?.issues.map((i) => i.message)).toEqual(["Email salah"]);
		expect(schema.safeParse(ok).success).toBe(true);
		expect(schema.safeParse({ ...ok, email: "a@b.co" }).success).toBe(true);
	});
});
