import {
	type KeyboardEvent,
	type MouseEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { axisProps, gridProps, tooltipStyle } from "@/lib/chart-theme";

// Small SVG Bar/Pie charts (#600), replacing recharts (~60 KB gzip). Only what the dashboard and
// reports render: grouped vertical bars, a donut/pie, hover + arrow-key tooltip, a legend.
// ponytail: no animation, stacking, brush, or line/area; add a chart lib back if those are needed.
// Class names `recharts-*` are kept: e2e specs and styles.css select on them.

const CHAR_W = 7.2; // 12px mono
const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
const LEGEND_H = 23;
const BAND_GAP = 0.1;
const BAR_GAP = 4;

export function niceTicks(min: number, max: number): number[] {
	let lo = Math.min(0, min);
	let hi = Math.max(0, max);
	if (lo === hi) return [0];
	const rough = (hi - lo) / 4;
	const m = 10 ** Math.floor(Math.log10(rough));
	const step = (STEPS.find((s) => s * m >= rough * (1 - 1e-9)) ?? 10) * m;
	lo = Math.floor(lo / step + 1e-9) * step;
	hi = Math.ceil(hi / step - 1e-9) * step;
	const out: number[] = [];
	for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toPrecision(12));
	return out;
}

function useWidth() {
	const ref = useRef<HTMLDivElement>(null);
	const [w, setW] = useState(0);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		// 600 fallback: jsdom has no layout
		const set = () => setW(el.clientWidth || 600);
		set();
		if (typeof ResizeObserver === "undefined") return;
		const ro = new ResizeObserver(set);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);
	return [ref, w] as const;
}

type Row = { name: string; value: string };

function Tip({
	x,
	y,
	flip,
	title,
	rows,
}: {
	x: number;
	y: number;
	flip: boolean;
	title?: string;
	rows: Row[];
}) {
	return (
		<div
			role="tooltip"
			className="recharts-tooltip-wrapper"
			style={{
				position: "absolute",
				left: x,
				top: y,
				transform: flip ? "translateX(calc(-100% - 20px))" : "translateX(10px)",
				pointerEvents: "none",
				whiteSpace: "nowrap",
				padding: 10,
				...tooltipStyle.contentStyle,
			}}
		>
			{title !== undefined && (
				<p style={{ margin: 0, ...tooltipStyle.labelStyle }}>{title}</p>
			)}
			{rows.map((r) => (
				<p
					key={r.name}
					style={{ margin: "4px 0 0", ...tooltipStyle.itemStyle }}
				>
					{r.name} : {r.value}
				</p>
			))}
		</div>
	);
}

// recharts sorts legend and tooltip items by name
const byName = <T extends { name: string }>(a: T[]) =>
	[...a].sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));

function Legend({ items }: { items: { name: string; fill: string }[] }) {
	return (
		<div
			className="recharts-legend-wrapper"
			style={{ display: "flex", justifyContent: "center", gap: 10 }}
		>
			{byName(items).map((i) => (
				<span
					key={i.name}
					className="recharts-legend-item"
					style={{ display: "inline-flex", alignItems: "center" }}
				>
					<span
						aria-hidden
						style={{
							width: 14,
							height: 14,
							marginRight: 4,
							background: i.fill,
						}}
					/>
					<span className="recharts-legend-item-text">{i.name}</span>
				</span>
			))}
		</div>
	);
}

const plain = (v: unknown) => String(v ?? "");

type Series = {
	key: string;
	name: string;
	fill: string;
	/** tooltip value for this series; falls back to `formatValue` */
	format?: (v: number) => string;
};

export function BarChart({
	data: input,
	xKey,
	series,
	height,
	formatX = plain,
	formatY = plain,
	formatValue = plain,
	yWidth = 60,
	right = 5,
	minTickGap = 5,
	legend = true,
}: {
	data: object[];
	xKey: string;
	series: Series[];
	height: number;
	formatX?: (v: string) => string;
	formatY?: (v: number) => string;
	/** tooltip value, default for series without their own `format` */
	formatValue?: (v: number) => string;
	yWidth?: number;
	right?: number;
	minTickGap?: number;
	legend?: boolean;
}) {
	const data = input as Record<string, unknown>[];
	const [ref, w] = useWidth();
	const [active, setActive] = useState<number | null>(null);
	const [pos, setPos] = useState({ x: 0, y: 0 });
	const L = 5 + yWidth;
	const T = 5;
	const plotW = Math.max(w - L - right, 0);
	const plotH = height - T - 35 - (legend ? LEGEND_H : 0);
	const n = data.length;
	const band = n ? plotW / n : 0;
	const vals = data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0));
	const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
	const lo = ticks[0];
	const hi = ticks[ticks.length - 1];
	const sy = (v: number) =>
		hi === lo ? T + plotH : T + plotH * (1 - (v - lo) / (hi - lo));
	const labels = data.map((d) => formatX(plain(d[xKey])));
	const every = band
		? Math.ceil(
				(Math.max(0, ...labels.map((l) => l.length)) * CHAR_W + minTickGap) /
					band,
			)
		: 1;
	const barW =
		(band * (1 - 2 * BAND_GAP) - (series.length - 1) * BAR_GAP) / series.length;

	const at = (i: number, x: number, y: number) => {
		setActive(i);
		setPos({ x, y });
	};
	const onMove = (e: MouseEvent<SVGSVGElement>) => {
		const r = e.currentTarget.getBoundingClientRect();
		const x = e.clientX - r.left;
		const i = Math.floor((x - L) / band);
		if (band && i >= 0 && i < n) at(i, x, e.clientY - r.top);
		else setActive(null);
	};
	const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
		const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		if (!d || !n) return;
		e.preventDefault();
		const i = Math.min(n - 1, Math.max(0, (active ?? (d > 0 ? -1 : n)) + d));
		at(i, L + band * (i + 0.5), T + 10);
	};

	return (
		<div
			ref={ref}
			className="recharts-responsive-container"
			style={{ position: "relative", width: "100%", height }}
		>
			{w > 0 && (
				<svg
					width={w}
					height={height - (legend ? LEGEND_H : 0)}
					role="application"
					aria-label={series.map((s) => s.name).join(", ")}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys move the tooltip (keyboard parity with hover)
					tabIndex={0}
					onMouseMove={onMove}
					onMouseLeave={() => setActive(null)}
					onKeyDown={onKey}
					onFocus={(e) => {
						if (active === null && n && e.target === e.currentTarget)
							at(n - 1, L + band * (n - 0.5), T + 10);
					}}
					onBlur={() => setActive(null)}
					style={{ outline: "none", display: "block" }}
				>
					{ticks.map((t) => (
						<g key={t}>
							<line
								x1={L}
								x2={L + plotW}
								y1={sy(t)}
								y2={sy(t)}
								stroke={gridProps.stroke}
							/>
							<text
								x={L - 8}
								y={sy(t)}
								dy="0.355em"
								textAnchor="end"
								fill={axisProps.stroke}
								fontSize={axisProps.fontSize}
								fontFamily={axisProps.fontFamily}
							>
								{formatY(t)}
							</text>
						</g>
					))}
					{active !== null && (
						<rect
							className="recharts-tooltip-cursor"
							x={L + band * active}
							y={T}
							width={band}
							height={plotH}
							fill="var(--pressed)"
						/>
					)}
					{data.map((d, i) =>
						series.map((s, j) => {
							const v = Number(d[s.key]) || 0;
							const y0 = sy(0);
							const y1 = sy(v);
							return (
								<rect
									key={`${i}-${s.key}`}
									className="recharts-bar-rectangle"
									x={L + band * (i + BAND_GAP) + j * (barW + BAR_GAP)}
									y={Math.min(y0, y1)}
									width={Math.max(barW, 0)}
									height={Math.abs(y0 - y1)}
									fill={s.fill}
								/>
							);
						}),
					)}
					<line
						x1={L}
						x2={L + plotW}
						y1={sy(0)}
						y2={sy(0)}
						stroke={axisProps.axisLine.stroke}
					/>
					{labels.map(
						(l, i) =>
							(n - 1 - i) % every === 0 && (
								<text
									key={`${i}-${l}`}
									x={L + band * (i + 0.5)}
									y={T + plotH + 17}
									textAnchor="middle"
									fill={axisProps.stroke}
									fontSize={axisProps.fontSize}
									fontFamily={axisProps.fontFamily}
								>
									{l}
								</text>
							),
					)}
				</svg>
			)}
			{legend && <Legend items={series} />}
			{active !== null && (
				<Tip
					x={pos.x}
					y={pos.y + 10}
					flip={pos.x > w / 2}
					title={labels[active]}
					rows={byName(series).map((s) => ({
						name: s.name,
						value: (s.format ?? formatValue)(Number(data[active][s.key]) || 0),
					}))}
				/>
			)}
		</div>
	);
}

export function PieChart({
	data: input,
	nameKey,
	valueKey,
	fills,
	height,
	innerRadius = 0,
	outerRadius = 100,
	paddingAngle = 0,
	legendHeight = LEGEND_H,
	compact = false,
}: {
	data: object[];
	nameKey: string;
	valueKey: string;
	fills: readonly string[];
	height: number;
	innerRadius?: number;
	outerRadius?: number;
	paddingAngle?: number;
	legendHeight?: number;
	/** percent-only ink labels with leader lines (dashboard) instead of "name pct%" in the slice color */
	compact?: boolean;
}) {
	const data = input as Record<string, unknown>[];
	const [ref, w] = useWidth();
	const [active, setActive] = useState<number | null>(null);
	const [pos, setPos] = useState({ x: 0, y: 0 });
	const svgH = height - legendHeight;
	const cx = w / 2;
	const cy = svgH / 2;
	const vals = data.map((d) => Math.max(Number(d[valueKey]) || 0, 0));
	const total = vals.reduce((a, b) => a + b, 0);
	const names = data.map((d) => plain(d[nameKey]));
	const fill = (i: number) => fills[i % fills.length];
	const pt = (r: number, deg: number) => {
		const a = (deg * Math.PI) / 180;
		return [cx + r * Math.cos(a), cy - r * Math.sin(a)] as const;
	};
	let acc = 0;
	const slices = vals.map((v, i) => {
		const sweep = total ? (v / total) * (360 - paddingAngle * data.length) : 0;
		const a0 = acc + paddingAngle * i;
		acc += sweep;
		return { a0, a1: a0 + Math.min(sweep, 359.99), v, i };
	});
	const arc = (a0: number, a1: number) => {
		const big = a1 - a0 > 180 ? 1 : 0;
		const [x0, y0] = pt(outerRadius, a0);
		const [x1, y1] = pt(outerRadius, a1);
		if (!innerRadius)
			return `M${cx},${cy}L${x0},${y0}A${outerRadius},${outerRadius} 0 ${big} 0 ${x1},${y1}Z`;
		const [x2, y2] = pt(innerRadius, a1);
		const [x3, y3] = pt(innerRadius, a0);
		return `M${x0},${y0}A${outerRadius},${outerRadius} 0 ${big} 0 ${x1},${y1}L${x2},${y2}A${innerRadius},${innerRadius} 0 ${big} 1 ${x3},${y3}Z`;
	};
	const onMove = (e: MouseEvent<SVGSVGElement>) => {
		const r = e.currentTarget.getBoundingClientRect();
		const dx = e.clientX - r.left - cx;
		const dy = cy - (e.clientY - r.top);
		const d = Math.hypot(dx, dy);
		const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
		const s = slices.find((s) => s.v && deg >= s.a0 && deg <= s.a1);
		if (s && d >= innerRadius && d <= outerRadius) {
			setActive(s.i);
			setPos({ x: e.clientX - r.left, y: e.clientY - r.top });
		} else setActive(null);
	};
	const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
		const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
		const n = data.length;
		if (!d || !n) return;
		e.preventDefault();
		const i = ((((active ?? (d > 0 ? -1 : 0)) + d) % n) + n) % n;
		const s = slices[i];
		const [x, y] = pt(outerRadius, (s.a0 + s.a1) / 2);
		setActive(i);
		setPos({ x, y });
	};

	return (
		<div
			ref={ref}
			className="recharts-responsive-container"
			style={{ position: "relative", width: "100%", height }}
		>
			{w > 0 && (
				<svg
					width={w}
					height={svgH}
					role="application"
					aria-label={names.join(", ")}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys move the tooltip (keyboard parity with hover)
					tabIndex={0}
					onMouseMove={onMove}
					onMouseLeave={() => setActive(null)}
					onKeyDown={onKey}
					onBlur={() => setActive(null)}
					style={{ outline: "none", display: "block" }}
				>
					{slices.map(
						(s) =>
							s.v > 0 && (
								<path
									key={names[s.i]}
									className="recharts-pie-sector"
									d={arc(s.a0, s.a1)}
									fill={fill(s.i)}
									stroke="var(--card)"
								/>
							),
					)}
					{slices.map((s) => {
						if (!s.v) return null;
						const mid = (s.a0 + s.a1) / 2;
						const [lx, ly] = pt(outerRadius + 20, mid);
						const [ex, ey] = pt(outerRadius, mid);
						const pct = `${((s.v / total) * 100).toFixed(0)}%`;
						return (
							<g key={names[s.i]}>
								{compact && (
									<path
										d={`M${ex},${ey}L${lx},${ly}`}
										stroke={fill(s.i)}
										fill="none"
									/>
								)}
								<text
									x={lx}
									y={ly}
									textAnchor={lx > cx ? "start" : "end"}
									dominantBaseline="central"
									fill={compact ? "var(--ink)" : fill(s.i)}
									fontFamily={compact ? "var(--font-mono)" : undefined}
									fontSize={compact ? 12 : undefined}
								>
									{compact ? pct : `${names[s.i]} ${pct}`}
								</text>
							</g>
						);
					})}
				</svg>
			)}
			<Legend items={names.map((name, i) => ({ name, fill: fill(i) }))} />
			{active !== null && (
				<Tip
					x={pos.x}
					y={pos.y + 10}
					flip={pos.x > w / 2}
					rows={[
						{
							name: names[active],
							value: String(vals[active]),
						},
					]}
				/>
			)}
		</div>
	);
}
