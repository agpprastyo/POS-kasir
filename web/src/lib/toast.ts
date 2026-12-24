import type { toast as sonner } from "sonner";

// sonner (~10 KB gzip) is loaded after first paint: callers use this shim, the Toaster
// (components/ui/sonner.tsx) calls toasterMounted() once subscribed so no toast is dropped.
let mounted: () => void;
const ready = new Promise<void>((r) => {
	mounted = r;
});
export const toasterMounted = () => mounted();
const load = () =>
	Promise.all([ready, import("sonner")]).then(([, m]) => m.toast);

export const toast = {
	success: (...a: Parameters<typeof sonner.success>) =>
		void load().then((t) => t.success(...a)),
	error: (...a: Parameters<typeof sonner.error>) =>
		void load().then((t) => t.error(...a)),
	dismiss: (...a: Parameters<typeof sonner.dismiss>) =>
		void load().then((t) => t.dismiss(...a)),
	promise: <T>(
		p: Promise<T>,
		data: Parameters<typeof sonner.promise<T>>[1],
	) => {
		p.catch(() => {});
		void load().then((t) => t.promise(p, data));
	},
};
