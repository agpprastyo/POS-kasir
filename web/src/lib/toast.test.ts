import { expect, it, vi } from "vitest";

const success = vi.fn();
vi.mock("@/components/ui/sonner", () => ({ toastStore: { success } }));

it("holds a toast until the Toaster mounts, then delivers it", async () => {
	const { toast, toasterMounted } = await import("./toast");
	toast.success("saved");
	await Promise.resolve();
	expect(success).not.toHaveBeenCalled();
	toasterMounted();
	await vi.waitFor(() =>
		expect(success).toHaveBeenCalledWith("saved", undefined),
	);
});
