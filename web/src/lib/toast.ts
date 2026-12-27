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

export type ToastItem = {
	id: string | number;
	type: ToastType;
	message: string;
	description?: string;
	style?: CSSProperties;
	action?: { label: string; onClick: () => void };
};

type Listener = (items: ToastItem[]) => void;

const DEFAULT_DURATION_MS = 4_000;
let seq = 0;
let ready = false;
let items: ToastItem[] = [];
const timers = new Map<string | number, ReturnType<typeof setTimeout>>();
const listeners = new Set<Listener>();
const pending: Array<() => void> = [];

const emit = () => {
	const snap = items.slice();
	for (const l of listeners) l(snap);
};

const clearTimer = (id: string | number) => {
	const t = timers.get(id);
	if (t) {
		clearTimeout(t);
		timers.delete(id);
	}
};

const remove = (id?: string | number) => {
	if (id === undefined) {
		for (const k of timers.keys()) clearTimer(k);
		items = [];
		emit();
		return;
	}
	clearTimer(id);
	const next = items.filter((x) => x.id !== id);
	if (next.length !== items.length) {
		items = next;
		emit();
	}
};

const schedule = (id: string | number, duration: number) => {
	clearTimer(id);
	if (Number.isFinite(duration) && duration > 0) {
		timers.set(
			id,
			setTimeout(() => remove(id), duration),
		);
	}
};

const upsert = (
	type: ToastType,
	message: string,
	options?: ToastOptions,
): string | number => {
	const id = options?.id ?? `toast-${++seq}`;
	const run = () => {
		const item: ToastItem = {
			id,
			type,
			message,
			description: options?.description,
			style: options?.style,
			action: options?.action,
		};
		const idx = items.findIndex((x) => x.id === id);
		items =
			idx >= 0 ? items.map((x, i) => (i === idx ? item : x)) : [...items, item];
		emit();
		if (type === "loading") {
			clearTimer(id);
		} else {
			schedule(id, options?.duration ?? DEFAULT_DURATION_MS);
		}
	};
	if (ready) run();
	else pending.push(run);
	return id;
};

export const toasterMounted = () => {
	ready = true;
	const queued = pending.splice(0);
	for (const fn of queued) fn();
};

export const subscribeToasts = (listener: Listener) => {
	listeners.add(listener);
	listener(items.slice());
	return () => {
		listeners.delete(listener);
	};
};

export const toast = {
	success: (message: string, options?: ToastOptions) =>
		upsert("success", message, options),
	error: (message: string, options?: ToastOptions) =>
		upsert("error", message, options),
	dismiss: (id?: string | number) => {
		if (ready) remove(id);
		else pending.push(() => remove(id));
	},
	promise: <T>(
		p: Promise<T>,
		data: {
			loading: string;
			success: string | ((val: T) => string);
			error?: string | ((err: unknown) => string);
			finally?: () => void;
		},
	) => {
		const id = upsert("loading", data.loading);
		p.then(
			(val) =>
				upsert(
					"success",
					typeof data.success === "function" ? data.success(val) : data.success,
					{ id },
				),
			(err) => {
				if (data.error === undefined) {
					remove(id);
					return;
				}
				upsert(
					"error",
					typeof data.error === "function" ? data.error(err) : data.error,
					{ id },
				);
			},
		).finally(() => data.finally?.());
		return id;
	},
};
