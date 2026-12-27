import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
	vi.resetModules();
	vi.useRealTimers();
});

it("holds a toast until the Toaster mounts, then delivers it", async () => {
	const { subscribeToasts, toast, toasterMounted } = await import("./toast");
	const received: string[][] = [];
	subscribeToasts((items) => received.push(items.map((x) => x.message)));
	toast.success("saved");
	expect(received.at(-1)).toEqual([]);
	toasterMounted();
	expect(received.at(-1)).toEqual(["saved"]);
});

it("replaces matching ids, dismisses, and resolves promise toasts", async () => {
	vi.useFakeTimers();
	const { subscribeToasts, toast, toasterMounted } = await import("./toast");
	let current: Array<{ id: string | number; type: string; message: string }> =
		[];
	subscribeToasts((items) => {
		current = items;
	});
	toasterMounted();

	toast.error("first", { id: "dup", duration: 5000 });
	toast.error("second", { id: "dup", duration: 5000 });
	expect(current).toHaveLength(1);
	expect(current[0]?.message).toBe("second");

	toast.dismiss("dup");
	expect(current).toHaveLength(0);

	toast.promise(Promise.resolve("ok"), {
		loading: "loading",
		success: "done",
		error: "failed",
	});
	expect(current[0]?.type).toBe("loading");
	await vi.advanceTimersByTimeAsync(0);
	expect(current[0]?.type).toBe("success");
	expect(current[0]?.message).toBe("done");
});
