export interface ParsedScaleWeight {
	value: number;
	unit: "kg" | "g";
	grams: number;
}

/**
 * Parses a common serial scale output line (e.g. "ST,GS,+0001.250kg" or "500 g").
 * Returns null if the line is empty, unstable, or cannot be parsed safely.
 */
export function parseScaleWeight(line: string): ParsedScaleWeight | null {
	const trimmed = line.trim();
	if (!trimmed) return null;
	if (/^US\b/i.test(trimmed)) return null;

	const match = trimmed.match(/([+-]?\d+(?:[.,]\d+)?)\s*(kg|g)\b/i);
	if (!match) return null;

	const numeric = Number.parseFloat(match[1].replace(",", "."));
	if (!Number.isFinite(numeric) || numeric < 0) return null;

	const unit = match[2].toLowerCase() === "kg" ? "kg" : "g";
	const grams =
		unit === "kg" ? Math.round(numeric * 1000) : Math.round(numeric);
	return { value: numeric, unit, grams };
}

export interface HidScannerOptions {
	onScan: (code: string) => void;
	/** Maximum gap in ms between consecutive scanner keystrokes (default 50ms). */
	maxIntervalMs?: number;
	/** Minimum barcode length to emit (default 4). */
	minLength?: number;
}

/**
 * Creates a keyboard event handler that detects rapid HID barcode scanner input
 * terminated by Enter. Safe fallback when no scanner hardware is attached.
 */
export function createHidScannerHandler(options: HidScannerOptions) {
	const maxIntervalMs = options.maxIntervalMs ?? 50;
	const minLength = options.minLength ?? 4;
	let buffer = "";
	let lastTime = 0;

	return {
		handleKeyDown(event: { key: string; timeStamp?: number }) {
			const now = event.timeStamp ?? Date.now();
			if (event.key === "Enter") {
				const code = buffer.trim();
				buffer = "";
				lastTime = 0;
				if (code.length >= minLength) {
					options.onScan(code);
				}
				return;
			}
			if (event.key.length !== 1) return;
			if (lastTime > 0 && now - lastTime > maxIntervalMs) {
				buffer = "";
			}
			buffer += event.key;
			lastTime = now;
		},
		reset() {
			buffer = "";
			lastTime = 0;
		},
	};
}
