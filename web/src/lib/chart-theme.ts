// Chart colors and chrome (#128). One color family: main series `accent`, the others neutral tokens
// (--chart-1..4 = accent, ink-2, control, hairline; styles.css). Text never uses series colors:
// labels, ticks and legend are `ink` / `ink-2`. Cards, grid, axis and tooltip use card tokens, no radius or shadow.
export const SERIES = [
	"var(--chart-1)",
	"var(--chart-2)",
	"var(--chart-3)",
	"var(--chart-4)",
] as const;

export const tooltipStyle = {
	contentStyle: {
		background: "var(--card)",
		border: "1px solid var(--hairline)",
		borderRadius: 0,
		boxShadow: "none",
		color: "var(--ink)",
		fontFamily: "var(--font-mono)",
		fontSize: 12,
	},
	labelStyle: { color: "var(--ink)" },
	itemStyle: { color: "var(--ink)" },
};

export const axisProps = {
	stroke: "var(--ink-2)",
	fontSize: 12,
	fontFamily: "var(--font-mono)",
	tickLine: false,
	axisLine: { stroke: "var(--hairline)" },
} as const;

export const gridProps = {
	vertical: false,
	stroke: "var(--hairline)",
} as const;

/** More than `SERIES.length` slices: keep the biggest ones, merge the rest into one `otherLabel` slice. */
export function mergeOther<T extends object>(
	rows: T[],
	valueKey: keyof T,
	nameKey: keyof T,
	otherLabel: string,
): T[] {
	if (rows.length <= SERIES.length) return rows;
	const sorted = [...rows].sort(
		(a, b) => Number(b[valueKey] ?? 0) - Number(a[valueKey] ?? 0),
	);
	const keep = sorted.slice(0, SERIES.length - 1);
	const rest = sorted.slice(SERIES.length - 1);
	const other = {
		...rest[0],
		[nameKey]: otherLabel,
		[valueKey]: rest.reduce((n, r) => n + Number(r[valueKey] ?? 0), 0),
	} as T;
	return [...keep, other];
}
