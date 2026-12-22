import { useState } from "react";

/** Reads hidden column keys; unknown keys dropped. Corrupt value or all hidden -> none hidden. */
export function readHiddenColumns(
	storageKey: string,
	columns: readonly string[],
): string[] {
	try {
		const raw = JSON.parse(localStorage.getItem(storageKey) ?? "null");
		if (!Array.isArray(raw)) return [];
		const hidden = columns.filter((c) => raw.includes(c));
		return hidden.length >= columns.length ? [] : hidden;
	} catch {
		return [];
	}
}

/** Per-browser column visibility. At least one column always stays visible. */
export function useColumnVisibility(
	storageKey: string,
	columns: readonly string[],
) {
	const [hidden, setHidden] = useState(() =>
		readHiddenColumns(storageKey, columns),
	);

	const commit = (next: string[]) => {
		setHidden(next);
		try {
			if (next.length) localStorage.setItem(storageKey, JSON.stringify(next));
			else localStorage.removeItem(storageKey);
		} catch {
			// ponytail: private mode / quota; choice just won't persist
		}
	};

	const isVisible = (col: string) => !hidden.includes(col);
	const visibleCount = columns.length - hidden.length;

	return {
		isVisible,
		visibleCount,
		toggle: (col: string) => {
			if (isVisible(col)) {
				if (visibleCount > 1) commit([...hidden, col]);
			} else commit(hidden.filter((c) => c !== col));
		},
		reset: () => commit([]),
		isDefault: hidden.length === 0,
	};
}
