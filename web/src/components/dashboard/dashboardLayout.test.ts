import { describe, expect, it } from "vitest";
import {
	DEFAULT_DASHBOARD_LAYOUT,
	moveWidget,
	setWidgetVisibility,
	toggleWidgetSize,
} from "./dashboardLayout";

describe("dashboardLayout (#134)", () => {
	it("moves a widget up and down without mutating input", () => {
		const down = moveWidget(DEFAULT_DASHBOARD_LAYOUT, "stats", "down");
		expect(down[0]?.id).toBe("sales_chart");
		expect(down[1]?.id).toBe("stats");
		expect(DEFAULT_DASHBOARD_LAYOUT[0]?.id).toBe("stats");

		const up = moveWidget(down, "stats", "up");
		expect(up[0]?.id).toBe("stats");
	});

	it("toggles widget size between full and half", () => {
		const resized = toggleWidgetSize(DEFAULT_DASHBOARD_LAYOUT, "stats");
		expect(resized.find((w) => w.id === "stats")?.size).toBe("half");
		const back = toggleWidgetSize(resized, "stats");
		expect(back.find((w) => w.id === "stats")?.size).toBe("full");
	});

	it("hides and restores widget visibility", () => {
		const hidden = setWidgetVisibility(
			DEFAULT_DASHBOARD_LAYOUT,
			"top_products",
			false,
		);
		expect(hidden.find((w) => w.id === "top_products")?.visible).toBe(false);
		const shown = setWidgetVisibility(hidden, "top_products", true);
		expect(shown.find((w) => w.id === "top_products")?.visible).toBe(true);
	});
});
