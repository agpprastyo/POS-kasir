import CircleCheckIcon from "lucide-react/dist/esm/icons/circle-check";
import Loader2Icon from "lucide-react/dist/esm/icons/loader-circle";
import OctagonXIcon from "lucide-react/dist/esm/icons/octagon-x";
import XIcon from "lucide-react/dist/esm/icons/x";
import { useEffect, useState } from "react";
import { type ToastOptions, type ToastType, toasterMounted } from "@/lib/toast";

type ToastItem = {
	id: string | number;
	type: ToastType;
	message: string;
	description?: string;
	style?: React.CSSProperties;
	action?: { label: string; onClick: () => void };
};

type Listener = (items: ToastItem[]) => void;

const DEFAULT_DURATION_MS = 4_000;
let seq = 0;
let items: ToastItem[] = [];
const timers = new Map<string | number, ReturnType<typeof setTimeout>>();
const listeners = new Set<Listener>();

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
	return id;
};

export const toastStore = {
	success: (message: string, options?: ToastOptions) =>
		upsert("success", message, options),
	error: (message: string, options?: ToastOptions) =>
		upsert("error", message, options),
	dismiss: remove,
	promise: <T,>(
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

const ToastRow = ({ item }: { item: ToastItem }) => {
	const [shown, setShown] = useState(false);
	useEffect(() => {
		const raf = requestAnimationFrame(() => setShown(true));
		return () => cancelAnimationFrame(raf);
	}, []);

	return (
		<div
			data-sonner-toast=""
			data-type={item.type}
			data-mounted={shown ? "true" : "false"}
			role="status"
			aria-live="polite"
			style={item.style}
			className={`cn-toast pointer-events-auto flex w-fit max-w-full items-center gap-2 rounded-sharp border border-border bg-popover px-3 py-2 text-xs leading-tight text-popover-foreground transition-[opacity,transform] duration-200 motion-reduce:transition-none ${shown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}
		>
			{item.type === "success" && (
				<CircleCheckIcon className="size-4 shrink-0" />
			)}
			{item.type === "error" && (
				<OctagonXIcon className="size-4 shrink-0 text-destructive" />
			)}
			{item.type === "loading" && (
				<Loader2Icon className="size-4 shrink-0 animate-spin" />
			)}
			<div className="min-w-0 flex-1">
				<div>{item.message}</div>
				{item.description && (
					<div className="mt-0.5 text-xs text-muted-foreground">
						{item.description}
					</div>
				)}
			</div>
			{item.action && (
				<button
					type="button"
					onClick={() => {
						item.action?.onClick();
						remove(item.id);
					}}
					className="shrink-0 rounded-sharp border border-border px-2 py-1 text-xs font-medium hover:bg-muted"
				>
					{item.action.label}
				</button>
			)}
			<button
				type="button"
				aria-label="Close"
				onClick={() => remove(item.id)}
				className="shrink-0 p-0.5 text-muted-foreground hover:text-foreground"
			>
				<XIcon className="size-3.5" />
			</button>
		</div>
	);
};

const Toaster = () => {
	const [list, setList] = useState<ToastItem[]>([]);

	useEffect(() => {
		listeners.add(setList);
		setList(items.slice());
		toasterMounted();
		return () => {
			listeners.delete(setList);
		};
	}, []);

	if (list.length === 0) return null;

	return (
		<section
			aria-label="Notifications"
			className="toaster pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-[min(22rem,calc(100vw-2rem))] flex-col items-end gap-2"
		>
			{list.map((item) => (
				<ToastRow key={item.id} item={item} />
			))}
		</section>
	);
};

export { Toaster };
export default Toaster;
