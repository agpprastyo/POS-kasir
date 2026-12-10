import { useEffect, useRef, useState } from "react";

export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 400;
export const SIDEBAR_STORAGE_KEY = "sidebar-width";
const KEY_STEP = 16;

const clamp = (n: number) => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, n));

function readStored(): number | null {
	try {
		const n = Number(localStorage.getItem(SIDEBAR_STORAGE_KEY));
		return Number.isFinite(n) && n > 0 ? clamp(n) : null;
	} catch {
		return null;
	}
}

/** User-chosen sidebar width (px). `null` keeps the responsive default (220, 280 on lg). */
export function useSidebarWidth() {
	const ref = useRef<HTMLDivElement>(null);
	const [stored, setStored] = useState<number | null>(readStored);
	const [current, setCurrent] = useState(0);
	const [resizing, setResizing] = useState(false);

	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const ro = new ResizeObserver(() => setCurrent(el.offsetWidth));
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	const set = (n: number) => {
		const w = Math.round(clamp(n));
		setStored(w);
		try {
			localStorage.setItem(SIDEBAR_STORAGE_KEY, String(w));
		} catch {
			// ponytail: private mode / quota; width just won't persist
		}
	};

	return {
		ref,
		style: stored
			? ({ "--sidebar-w": `${stored}px` } as React.CSSProperties)
			: undefined,
		resizing,
		value: clamp(current),
		onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
			e.currentTarget.setPointerCapture(e.pointerId);
			setResizing(true);
		},
		onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
			if (!resizing || !ref.current) return;
			set(e.clientX - ref.current.getBoundingClientRect().left);
		},
		onPointerUp: () => setResizing(false),
		onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
			const next = {
				ArrowLeft: (stored ?? current) - KEY_STEP,
				ArrowRight: (stored ?? current) + KEY_STEP,
				Home: SIDEBAR_MIN,
				End: SIDEBAR_MAX,
			}[e.key];
			if (next === undefined) return;
			e.preventDefault();
			set(next);
		},
	};
}
