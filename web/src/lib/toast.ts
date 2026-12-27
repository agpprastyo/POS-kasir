import type { CSSProperties } from "react";

export type ToastType = "success" | "error" | "loading";

export type ToastOptions = {
	id?: string | number;
	duration?: number;
	description?: string;
	style?: CSSProperties;
	closeButton?: boolean;
	position?: string;
	action?: { label: string; onClick: () => void };
};

type PromiseData<T> = {
	loading: string;
	success: string | ((val: T) => string);
	error?: string | ((err: unknown) => string);
	finally?: () => void;
};

type Store = {
	success: (message: string, options?: ToastOptions) => string | number;
	error: (message: string, options?: ToastOptions) => string | number;
	dismiss: (id?: string | number) => void;
	promise: <T>(p: Promise<T>, data: PromiseData<T>) => string | number;
};

let mounted: () => void;
const ready = new Promise<void>((r) => {
	mounted = r;
});
export const toasterMounted = () => mounted();
const load = () =>
	Promise.all([ready, import("@/components/ui/sonner")]).then(
		([, m]) => m.toastStore as Store,
	);

export const toast = {
	success: (message: string, options?: ToastOptions) =>
		void load().then((t) => t.success(message, options)),
	error: (message: string, options?: ToastOptions) =>
		void load().then((t) => t.error(message, options)),
	dismiss: (id?: string | number) => void load().then((t) => t.dismiss(id)),
	promise: <T>(p: Promise<T>, data: PromiseData<T>) => {
		p.catch(() => {});
		void load().then((t) => t.promise(p, data));
	},
};
