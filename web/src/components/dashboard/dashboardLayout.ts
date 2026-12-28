export type DashboardWidgetId =
	| "stats"
	| "sales_chart"
	| "top_products"
	| "payment_chart"
	| "quick_actions";

export type DashboardWidgetSize = "full" | "half";

export interface DashboardWidgetConfig {
	id: DashboardWidgetId;
	size: DashboardWidgetSize;
	visible: boolean;
}

export const DEFAULT_DASHBOARD_LAYOUT: DashboardWidgetConfig[] = [
	{ id: "stats", size: "full", visible: true },
	{ id: "sales_chart", size: "half", visible: true },
	{ id: "top_products", size: "half", visible: true },
	{ id: "payment_chart", size: "half", visible: true },
	{ id: "quick_actions", size: "half", visible: true },
];

const VALID_IDS = new Set<DashboardWidgetId>(
	DEFAULT_DASHBOARD_LAYOUT.map((w) => w.id),
);

function storageKey(userId?: string): string {
	return `lokakas_dashboard_layout:${userId || "default"}`;
}

export function loadDashboardLayout(userId?: string): DashboardWidgetConfig[] {
	try {
		const raw = localStorage.getItem(storageKey(userId));
		if (!raw) return DEFAULT_DASHBOARD_LAYOUT;
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return DEFAULT_DASHBOARD_LAYOUT;
		const seen = new Set<DashboardWidgetId>();
		const result: DashboardWidgetConfig[] = [];
		for (const item of parsed) {
			if (
				item &&
				typeof item === "object" &&
				VALID_IDS.has(item.id) &&
				!seen.has(item.id) &&
				(item.size === "full" || item.size === "half") &&
				typeof item.visible === "boolean"
			) {
				seen.add(item.id);
				result.push({
					id: item.id,
					size: item.size,
					visible: item.visible,
				});
			}
		}
		for (const def of DEFAULT_DASHBOARD_LAYOUT) {
			if (!seen.has(def.id)) result.push({ ...def });
		}
		return result;
	} catch {
		return DEFAULT_DASHBOARD_LAYOUT;
	}
}

export function saveDashboardLayout(
	layout: DashboardWidgetConfig[],
	userId?: string,
): void {
	try {
		localStorage.setItem(storageKey(userId), JSON.stringify(layout));
	} catch {
		// ignore quota / private mode errors
	}
}

export function resetDashboardLayout(userId?: string): DashboardWidgetConfig[] {
	try {
		localStorage.removeItem(storageKey(userId));
	} catch {
		// ignore
	}
	return DEFAULT_DASHBOARD_LAYOUT.map((w) => ({ ...w }));
}

export function moveWidget(
	layout: DashboardWidgetConfig[],
	id: DashboardWidgetId,
	direction: "up" | "down",
): DashboardWidgetConfig[] {
	const idx = layout.findIndex((w) => w.id === id);
	if (idx < 0) return layout;
	const target = direction === "up" ? idx - 1 : idx + 1;
	if (target < 0 || target >= layout.length) return layout;
	const next = [...layout];
	const a = next[idx];
	const b = next[target];
	if (!a || !b) return layout;
	next[idx] = b;
	next[target] = a;
	return next;
}

export function toggleWidgetSize(
	layout: DashboardWidgetConfig[],
	id: DashboardWidgetId,
): DashboardWidgetConfig[] {
	return layout.map((w) =>
		w.id === id ? { ...w, size: w.size === "full" ? "half" : "full" } : w,
	);
}

export function setWidgetVisibility(
	layout: DashboardWidgetConfig[],
	id: DashboardWidgetId,
	visible: boolean,
): DashboardWidgetConfig[] {
	return layout.map((w) => (w.id === id ? { ...w, visible } : w));
}
