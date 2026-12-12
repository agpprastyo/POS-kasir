import type { BrandingSettings, PrinterSettings } from "@pos-kasir/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
let options: { queryFn?: () => Promise<unknown> } = {};
let mutation: { mutationFn?: (v: never) => Promise<unknown> } = {};

vi.mock("@/lib/api/client", () => ({
	axiosInstance: { get: m.get, put: m.put, post: m.post },
	printerApi: {},
}));
vi.mock("@/lib/auth/rbac", () => ({
	useRBAC: () => ({ canAccessApi: () => true }),
}));
vi.mock("@tanstack/react-query", () => ({
	useQuery: (o: typeof options) => {
		options = o;
		return {};
	},
	useMutation: (o: typeof mutation) => {
		mutation = o;
		return {};
	},
	useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

import {
	useBrandingSettingsQuery,
	usePrinterSettingsQuery,
	useUpdateBrandingSettingsMutation,
	useUpdateLogoMutation,
	useUpdatePrinterSettingsMutation,
} from "./settings";

const envelope = (data: unknown) => ({
	data: { success: true, message: "ok", data },
});

beforeEach(() => vi.resetAllMocks());

describe("settings queries use the shared bodies", () => {
	it("branding: GET unwraps data, PUT sends the body as is", async () => {
		const branding: BrandingSettings = { app_name: "Toko", app_logo: "/a.png" };
		m.get.mockResolvedValue(envelope(branding));
		m.put.mockResolvedValue(envelope(branding));
		useBrandingSettingsQuery();
		expect(await options.queryFn?.()).toEqual(branding);
		expect(m.get).toHaveBeenCalledWith("/settings/branding");
		useUpdateBrandingSettingsMutation();
		expect(await mutation.mutationFn?.(branding as never)).toEqual(branding);
		expect(m.put).toHaveBeenCalledWith("/settings/branding", branding);
	});

	it("printer: GET unwraps data, PUT sends the body as is", async () => {
		const printer: PrinterSettings = {
			connection: "bt://",
			paper_width: "58mm",
			auto_print: false,
			print_method: "FE",
		};
		m.get.mockResolvedValue(envelope(printer));
		m.put.mockResolvedValue(envelope(printer));
		usePrinterSettingsQuery();
		expect(await options.queryFn?.()).toEqual(printer);
		expect(m.get).toHaveBeenCalledWith("/settings/printer");
		useUpdatePrinterSettingsMutation();
		expect(await mutation.mutationFn?.(printer as never)).toEqual(printer);
		expect(m.put).toHaveBeenCalledWith("/settings/printer", printer);
	});

	it("logo: posts multipart `logo` and returns { logoUrl }", async () => {
		m.post.mockResolvedValue(envelope({ logoUrl: "/assets/branding/logo-1" }));
		useUpdateLogoMutation();
		const file = new File(["x"], "l.png", { type: "image/png" });
		expect(await mutation.mutationFn?.(file as never)).toEqual({
			logoUrl: "/assets/branding/logo-1",
		});
		const [path, form] = m.post.mock.calls[0];
		expect(path).toBe("/settings/branding/logo");
		expect((form as FormData).get("logo")).toBe(file);
	});
});
