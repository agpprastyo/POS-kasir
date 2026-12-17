// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Pencil, Trash2 } from "lucide-react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RowActions } from "./row-actions";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (k: string) => k }),
}));

const onEdit = vi.fn();
const actions = [
	{ key: "edit", label: "Edit", icon: Pencil, onSelect: onEdit },
	{
		key: "delete",
		label: "Delete",
		icon: Trash2,
		onSelect: vi.fn(),
		destructive: true,
	},
];

beforeAll(() => {
	globalThis.ResizeObserver ??= class {
		observe() {}
		unobserve() {}
		disconnect() {}
	};
});
afterEach(cleanup);

describe("RowActions", () => {
	it("renders icon-only inline buttons keeping aria-label, no text", () => {
		const { container } = render(
			<RowActions actions={actions} menuLabel="Actions" />,
		);
		const inline = container.querySelector('[data-slot="row-actions-inline"]');
		const del = screen.getByRole("button", { name: "Delete" });
		expect(inline?.contains(del)).toBe(true);
		expect(del.textContent).toBe("");
		expect(del.className).toContain("size-11");
		expect(del.className).toContain("text-destructive");
		expect(del.className).not.toContain("@2xl");
	});

	it("shows tooltip with label on keyboard focus", async () => {
		render(<RowActions actions={actions} menuLabel="Actions" />);
		fireEvent.focus(screen.getByRole("button", { name: "Edit" }));
		expect((await screen.findByRole("tooltip")).textContent).toBe("Edit");
	});

	it("keeps the narrow menu with text labels", async () => {
		render(<RowActions actions={actions} menuLabel="Actions" />);
		fireEvent.keyDown(
			screen.getByRole("button", { name: "common.open_menu" }),
			{ key: "Enter" },
		);
		expect(await screen.findByRole("menuitem", { name: "Edit" })).toBeTruthy();
		expect(screen.getByRole("menuitem", { name: "Delete" })).toBeTruthy();
	});
});
