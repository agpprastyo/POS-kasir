// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import i18n from "i18next";
import { afterEach, describe, expect, it } from "vitest";
import "@/lib/i18n";
import type { User } from "@/lib/api/query/user";
import { UsersTable } from "./UsersTable";

afterEach(cleanup);

const user = (role: string): User =>
	({
		id: role,
		username: `u-${role}`,
		email: `${role}@x.test`,
		role,
		is_active: true,
	}) as unknown as User;

describe("UsersTable role badge", () => {
	// PNTC: AUTH-P22
	it("AUTH-P22 translates super_admin and shows a custom role name as is", () => {
		render(
			<UsersTable
				users={[user("super_admin"), user("Kepala Gudang")]}
				t={i18n.getFixedT("en")}
				renderActions={() => null}
			/>,
		);
		expect(screen.getByText("Super Admin")).toBeTruthy();
		expect(screen.getByText("Kepala Gudang")).toBeTruthy();
		expect(screen.queryByText(/users\.roles/)).toBeNull();
	});
});
