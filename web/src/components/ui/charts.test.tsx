// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BarChart, niceTicks, PieChart } from "./charts";

afterEach(cleanup);

const series = [
	{ key: "a", name: "Pendapatan", fill: "red" },
	{ key: "b", name: "Pesanan", fill: "blue" },
];
const data = [
	{ d: "2026-01-01", a: 100000, b: 2 },
	{ d: "2026-01-02", a: 50000, b: 1 },
	{ d: "2026-01-03", a: 0, b: 0 },
];

describe("niceTicks", () => {
	it("rounds to a 0-based nice scale", () => {
		expect(niceTicks(0, 190000)).toEqual([0, 50000, 100000, 150000, 200000]);
		expect(niceTicks(0, 7)).toEqual([0, 2, 4, 6, 8]);
		expect(niceTicks(0, 240000)).toEqual([0, 60000, 120000, 180000, 240000]);
	});
	it("no values gives a lone zero tick", () => {
		expect(niceTicks(0, 0)).toEqual([0]);
	});
});

describe("BarChart", () => {
	const renderBars = (rows = data) =>
		render(
			<BarChart
				data={rows}
				xKey="d"
				series={series}
				height={300}
				formatX={(v) => `D${v.slice(-2)}`}
				formatY={(v) => `Rp${v / 1000}k`}
				formatValue={(v) => `Rp ${v}`}
			/>,
		);

	it("draws one bar per datum and series, y ticks and legend", () => {
		const { container } = renderBars();
		expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(
			6,
		);
		expect(screen.getByText("Rp100k")).toBeTruthy();
		expect(screen.getByText("D01")).toBeTruthy();
		expect(screen.getByText("Pendapatan")).toBeTruthy();
		expect(
			container.querySelector(".recharts-responsive-container"),
		).toBeTruthy();
	});

	it("shows a tooltip on hover and on arrow keys, hides it on blur", () => {
		renderBars();
		const svg = screen.getByRole("application");
		svg.getBoundingClientRect = () => ({ left: 0, top: 0 }) as DOMRect;
		fireEvent.mouseMove(svg, { clientX: 70, clientY: 50 });
		expect(screen.getByRole("tooltip").textContent).toContain("D01");
		expect(screen.getByRole("tooltip").textContent).toContain(
			"Pendapatan : Rp 100000",
		);
		fireEvent.mouseLeave(svg);
		expect(screen.queryByRole("tooltip")).toBeNull();
		fireEvent.keyDown(svg, { key: "ArrowLeft" });
		expect(screen.getByRole("tooltip").textContent).toContain("D03");
		fireEvent.keyDown(svg, { key: "ArrowLeft" });
		expect(screen.getByRole("tooltip").textContent).toContain("D02");
		fireEvent.blur(svg);
		expect(screen.queryByRole("tooltip")).toBeNull();
	});

	it("RPT-P09 series format overrides formatValue; series without it falls back", () => {
		render(
			<BarChart
				data={data}
				xKey="d"
				series={[series[0], { ...series[1], format: (v) => `${v} pcs` }]}
				height={300}
				formatValue={(v) => `Rp ${v}`}
			/>,
		);
		const svg = screen.getByRole("application");
		svg.getBoundingClientRect = () => ({ left: 0, top: 0 }) as DOMRect;
		fireEvent.mouseMove(svg, { clientX: 70, clientY: 50 });
		const tip = screen.getByRole("tooltip").textContent;
		expect(tip).toContain("Pendapatan : Rp 100000");
		expect(tip).toContain("Pesanan : 2 pcs");
	});

	it("empty data renders axes without bars or crash", () => {
		const { container } = renderBars([]);
		expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(
			0,
		);
		fireEvent.keyDown(screen.getByRole("application"), { key: "ArrowRight" });
		expect(screen.queryByRole("tooltip")).toBeNull();
	});
});

describe("PieChart", () => {
	const rows = [
		{ n: "Tunai", c: 3 },
		{ n: "QRIS", c: 1 },
	];
	const renderPie = (d: object[]) =>
		render(
			<PieChart
				data={d}
				nameKey="n"
				valueKey="c"
				fills={["red", "blue"]}
				height={300}
			/>,
		);

	it("draws a slice, percent label and legend entry per row", () => {
		const { container } = renderPie(rows);
		expect(container.querySelectorAll(".recharts-pie-sector")).toHaveLength(2);
		expect(screen.getByText("Tunai 75%")).toBeTruthy();
		expect(screen.getByText("QRIS 25%")).toBeTruthy();
		expect(container.querySelectorAll(".recharts-legend-item")).toHaveLength(2);
	});

	it("shows a tooltip with the focused slice on arrow keys", () => {
		renderPie(rows);
		const svg = screen.getByRole("application");
		fireEvent.keyDown(svg, { key: "ArrowRight" });
		expect(screen.getByRole("tooltip").textContent).toBe("Tunai : 3");
		fireEvent.keyDown(svg, { key: "ArrowRight" });
		expect(screen.getByRole("tooltip").textContent).toBe("QRIS : 1");
	});

	it("empty data renders nothing but the container", () => {
		const { container } = renderPie([]);
		expect(container.querySelectorAll(".recharts-pie-sector")).toHaveLength(0);
	});
});
