// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { type ReactNode, Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
	guard: vi.fn(),
	logout: vi.fn(),
	navigate: vi.fn(),
	toast: vi.fn(),
	dismiss: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (orig) => ({
	...(await orig<object>()),
	createFileRoute: () => (o: unknown) => ({ options: o }),
	Outlet: () => null,
	redirect: vi.fn(),
	useParams: () => ({ locale: "id" }),
	useRouter: () => ({ navigate: m.navigate }),
}));
vi.mock("@tanstack/react-query", () => ({
	useQueryClient: () => ({}),
	useQuery: () => ({ data: undefined, isLoading: false, refetch: () => {} }),
}));
vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (k: string) => k }),
	initReactI18next: { type: "3rdParty", init: () => {} },
}));
vi.mock("@/lib/toast", () => ({
	toast: { error: m.toast, dismiss: m.dismiss },
}));
vi.mock("@/offline/outbox", () => ({ guardLogout: m.guard }));
vi.mock("@/context/AuthContext", () => ({
	useAuth: () => ({ user: { id: "u1" }, logout: m.logout }),
}));
vi.mock("@/hooks/useNavigationMenu", () => ({
	useNavigationMenu: () => ({ filteredMenu: [] }),
}));
vi.mock("@/hooks/useSidebarWidth", () => ({
	useSidebarWidth: () => ({ style: {}, resizing: false }),
}));
vi.mock("@/lib/api/query/auth", () => ({ meQueryOptions: () => ({}) }));
vi.mock("@/lib/api/query/settings", () => ({
	useBrandingSettingsQuery: () => ({ data: undefined }),
}));
vi.mock("@/components/modals/CloseShiftModal", () => ({
	CloseShiftModal: () => null,
}));
vi.mock("@/components/modals/OpenShiftModal", () => ({
	OpenShiftModal: () => null,
}));
vi.mock("@/components/dashboard/DashboardMobileNav", () => ({
	DashboardMobileNav: () => null,
}));
vi.mock("@/components/dashboard/DashboardSidebar", () => ({
	DashboardSidebar: (p: { handleLogout: () => void }): ReactNode => (
		<button type="button" onClick={p.handleLogout}>
			logout
		</button>
	),
}));

import { Route } from "./../routes/$locale/_dashboard";

const Layout = (Route as unknown as { options: { component: () => ReactNode } })
	.options.component;

const press = async () => {
	// The route component is split lazily: await the suspended first render.
	await act(async () => {
		render(
			<Suspense>
				<Layout />
			</Suspense>,
		);
	});
	fireEvent.click(await screen.findByText("logout"));
};

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("dashboard handleLogout offline guard", () => {
	// PNTC: OFFL-N25
	it("a failing outbox read keeps the session, toasts once per id and retries", async () => {
		m.guard.mockRejectedValue(new Error("idb"));
		await press();
		await vi.waitFor(() => expect(m.toast).toHaveBeenCalledTimes(1));
		expect(m.toast.mock.calls[0][0]).toBe("offline.guard_failed");
		expect(m.toast.mock.calls[0][1]).toMatchObject({ id: "guard-failed" });
		expect(m.logout).not.toHaveBeenCalled();

		// isLoggingOut was reset: a second press tries again with the same toast id.
		fireEvent.click(screen.getByText("logout"));
		await vi.waitFor(() => expect(m.toast).toHaveBeenCalledTimes(2));
		expect(m.toast.mock.calls[1][1]).toMatchObject({ id: "guard-failed" });
		expect(m.logout).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N25
	it("the explicit toast action signs out without the local queue", async () => {
		m.guard.mockRejectedValue(new Error("idb"));
		m.logout.mockResolvedValue(undefined);
		await press();
		await vi.waitFor(() => expect(m.toast).toHaveBeenCalled());
		expect(m.logout).not.toHaveBeenCalled();
		m.toast.mock.calls[0][1].action.onClick();
		await vi.waitFor(() => expect(m.navigate).toHaveBeenCalled());
		expect(m.logout).toHaveBeenCalledTimes(1);
	});

	it("a clean guard signs out", async () => {
		m.guard.mockResolvedValue({ blocking: 0, kept: 0 });
		m.logout.mockResolvedValue(undefined);
		await press();
		await vi.waitFor(() => expect(m.navigate).toHaveBeenCalled());
		expect(m.toast).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N25
	it("a stale action is a no-op after a later guard found blocking sales, and runs once when live", async () => {
		m.guard.mockRejectedValueOnce(new Error("idb"));
		m.guard.mockResolvedValue({ blocking: 1, kept: 0 });
		m.logout.mockResolvedValue(undefined);
		await press();
		await vi.waitFor(() => expect(m.toast).toHaveBeenCalledTimes(1));
		const stale = m.toast.mock.calls[0][1].action.onClick;
		fireEvent.click(screen.getByText("logout"));
		await vi.waitFor(() => expect(m.toast).toHaveBeenCalledTimes(2));
		expect(m.dismiss).toHaveBeenCalledWith("guard-failed");
		stale();
		expect(m.logout).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N25
	it("the live action runs once even when pressed twice", async () => {
		m.guard.mockRejectedValue(new Error("idb"));
		m.logout.mockResolvedValue(undefined);
		await press();
		await vi.waitFor(() => expect(m.toast).toHaveBeenCalled());
		const act = m.toast.mock.calls[0][1].action.onClick;
		act();
		act();
		await vi.waitFor(() => expect(m.navigate).toHaveBeenCalled());
		expect(m.logout).toHaveBeenCalledTimes(1);
	});

	// PNTC: OFFL-N25
	it("a failed chunk load of the outbox module fails closed with the toast", async () => {
		try {
			vi.doMock("@/offline/outbox", () => {
				throw new Error("Failed to fetch dynamically imported module");
			});
			await press();
			await vi.waitFor(() => expect(m.toast).toHaveBeenCalled());
			expect(m.toast.mock.calls[0][1]).toMatchObject({ id: "guard-failed" });
			expect(m.logout).not.toHaveBeenCalled();
		} finally {
			vi.doUnmock("@/offline/outbox");
		}
	});
});
