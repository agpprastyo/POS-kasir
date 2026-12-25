// @vitest-environment jsdom

import { execFileSync } from "node:child_process";
import type { Permission } from "@pos-kasir/shared/permissions";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { loadLocale } from "@/lib/i18n";
import { OWN_ROLE_HINT_ID, PermissionMatrix } from "./PermissionMatrix";

afterEach(cleanup);
beforeAll(() => loadLocale("en"));

let last: Permission[] = [];
function Harness({
	initial = [],
	pinned,
}: {
	initial?: Permission[];
	pinned?: Permission[];
}) {
	const [v, setV] = useState(initial);
	last = v;
	return <PermissionMatrix value={v} onChange={setV} pinned={pinned} />;
}
const box = (name: string) => screen.getByRole("checkbox", { name });
const isOn = (name: string) =>
	box(name).getAttribute("aria-checked") === "true";

describe("PermissionMatrix", () => {
	// PNTC: AUTH-P59
	it("AUTH-P59 renders one cell per resource x action and ticks a single cell", () => {
		render(<Harness />);
		expect(screen.getAllByRole("row")).toHaveLength(6);
		fireEvent.click(screen.getAllByRole("checkbox")[1]);
		expect(last).toEqual(["product.read", "product.create"]);
	});

	// PNTC: AUTH-P60
	it("AUTH-P60 pos.use and data.read toggle alone", () => {
		render(<Harness />);
		fireEvent.click(box("Use the cashier (checkout, shifts, orders)"));
		fireEvent.click(box("Read products, categories, customers and promotions"));
		expect(last).toEqual(["pos.use", "data.read"]);
		fireEvent.click(box("Read products, categories, customers and promotions"));
		expect(last).toEqual(["pos.use"]);
	});

	// PNTC: AUTH-N96
	it("AUTH-N96 create/update/delete lock read of the same resource only", () => {
		render(<Harness initial={["user.read", "user.update"]} />);
		const read = box("View users");
		expect(read.getAttribute("aria-checked")).toBe("true");
		expect(read.hasAttribute("disabled")).toBe(true);
		expect(box("View products").hasAttribute("disabled")).toBe(false);
		fireEvent.click(box("Edit and deactivate users"));
		expect(last).toEqual(["user.read"]);
		expect(read.hasAttribute("disabled")).toBe(false);
	});

	// PNTC: AUTH-N97
	it("AUTH-N97 pinned role.manage is ticked, cannot be removed and names its reason", () => {
		render(<Harness initial={["role.manage"]} pinned={["role.manage"]} />);
		expect(isOn("Manage roles")).toBe(true);
		expect(box("Manage roles").hasAttribute("disabled")).toBe(true);
		expect(box("Manage roles").getAttribute("aria-describedby")).toBe(
			OWN_ROLE_HINT_ID,
		);
	});

	// PNTC: AUTH-N96
	it("AUTH-N96 a locked read is announced with its reason, a free one is not", () => {
		render(<Harness initial={["user.read", "user.update"]} />);
		const id = box("View users").getAttribute("aria-describedby") ?? "";
		expect(document.getElementById(id)?.textContent).toMatch(/required by/);
		expect(box("View products").hasAttribute("aria-describedby")).toBe(false);
	});

	// PNTC: AUTH-N98
	it("AUTH-N98 permission sync guardrail passes and its self-test passes", () => {
		for (const arg of ["--self-test", ""])
			execFileSync(
				"bun",
				["../scripts/check-permission-sync.mjs", arg].filter(Boolean),
				{ stdio: "pipe" },
			);
	});
});
