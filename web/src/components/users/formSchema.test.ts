import { describe, expect, it } from "vitest";
import { userFormSchema } from "./formSchema";

const msg = { username: "Nama wajib", email: "Email salah", password: "Min 6" };
const ok = {
	username: "ani",
	email: "a@b.co",
	password: "secret1",
	role: "cashier",
};

describe("userFormSchema", () => {
	it("each invalid field yields exactly one i18n message", () => {
		const r = userFormSchema(msg, false).safeParse({
			...ok,
			username: "",
			email: "x",
			password: "123",
		});
		expect(r.error?.issues.map((i) => i.message).sort()).toEqual(
			["Email salah", "Min 6", "Nama wajib"].sort(),
		);
	});

	it("rejects unknown role; password optional on edit", () => {
		expect(
			userFormSchema(msg, false).safeParse({ ...ok, role: "root" }).success,
		).toBe(false);
		expect(
			userFormSchema(msg, true).safeParse({ ...ok, password: "" }).success,
		).toBe(true);
	});
});
