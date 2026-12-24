// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { roleFormSchema } from "@/components/roles/formSchema";
import { toast } from "@/lib/toast";
import { HttpError } from "../http";

const m = vi.hoisted(() => ({
	put: vi.fn(),
	del: vi.fn(),
	post: vi.fn(),
	invalidate: vi.fn(),
}));
vi.mock("../../api/client.ts", () => ({
	http: { put: m.put, delete: m.del, post: m.post },
}));
vi.mock("@/lib/auth/rbac", () => ({
	useRBAC: () => ({ canAccessApi: () => true }),
}));
vi.mock("@/lib/i18n", () => ({ default: { t: (k: string) => k } }));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
let opts: {
	mutationFn: (v: unknown) => Promise<unknown>;
	onSuccess: (d: unknown, v: unknown) => Promise<void>;
	onError: (e: unknown) => void;
};
vi.mock("@tanstack/react-query", async (orig) => ({
	...(await orig<typeof import("@tanstack/react-query")>()),
	useMutation: (o: typeof opts) => {
		opts = o;
		return {};
	},
	useQueryClient: () => ({ invalidateQueries: m.invalidate }),
}));

import { useRoleMutation } from "./roles";

const ok = { data: { success: true, message: "ok", data: {} } };
const setup = () => {
	useRoleMutation();
	return opts;
};

afterEach(() => vi.clearAllMocks());

describe("roles mutation (AUTH-P32)", () => {
	it("edit sends PUT to the encoded id with the body", async () => {
		m.put.mockResolvedValue(ok);
		await setup().mutationFn({
			kind: "update",
			id: "a/b",
			body: {
				name: "Gudang",
				permissions: ["product.create", "product.update"],
			},
		});
		expect(m.put).toHaveBeenCalledWith("/roles/a%2Fb", {
			name: "Gudang",
			permissions: ["product.create", "product.update"],
		});
	});

	it("delete sends DELETE to the encoded id", async () => {
		m.del.mockResolvedValue(ok);
		await setup().mutationFn({ kind: "delete", id: "r 1" });
		expect(m.del).toHaveBeenCalledWith("/roles/r%201");
	});

	it("success refreshes roles and users and toasts the kind", async () => {
		await setup().onSuccess(null, { kind: "delete" });
		expect(m.invalidate).toHaveBeenCalledWith({ queryKey: ["roles"] });
		expect(m.invalidate).toHaveBeenCalledWith({ queryKey: ["users"] });
		expect(toast.success).toHaveBeenCalledWith("roles.messages.delete_success");
	});

	it("shows the server message on failure, a generic one without it", () => {
		const o = setup();
		o.onError(
			new HttpError("failed", {
				status: 409,
				headers: {},
				data: { success: false, message: "Role is still assigned" },
			}),
		);
		expect(toast.error).toHaveBeenLastCalledWith("Role is still assigned");
		o.onError(new HttpError("Network Error"));
		expect(toast.error).toHaveBeenLastCalledWith("roles.messages.failed");
	});
});

describe("role form validation", () => {
	it("rejects an empty, blank or too long name and unknown permissions", () => {
		const bad = (name: string, permissions: string[] = []) =>
			roleFormSchema.safeParse({ name, permissions }).success;
		expect(bad("")).toBe(false);
		expect(bad("   ")).toBe(false);
		expect(bad("x".repeat(65))).toBe(false);
		expect(bad("Gudang", ["nope"])).toBe(false);
		expect(bad("Gudang", ["product.create", "product.update"])).toBe(true);
	});
});
