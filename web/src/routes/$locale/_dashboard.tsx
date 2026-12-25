import { useQueryClient } from "@tanstack/react-query";
import {
	createFileRoute,
	Outlet,
	redirect,
	useParams,
	useRouter,
} from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { DashboardMobileNav } from "@/components/dashboard/DashboardMobileNav";
import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";
import { CloseShiftModal } from "@/components/modals/CloseShiftModal";
import { OpenShiftModal } from "@/components/modals/OpenShiftModal";
import { useAuth } from "@/context/AuthContext";
import { useAppWebSocket } from "@/hooks/useAppWebSocket";
import { useNavigationMenu } from "@/hooks/useNavigationMenu";
import { useSidebarWidth } from "@/hooks/useSidebarWidth";
import { meQueryOptions } from "@/lib/api/query/auth";
import { useBrandingSettingsQuery } from "@/lib/api/query/settings";
import { usePermissions } from "@/lib/auth/rbac";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { ordersQueryKeyForEvent } from "@/lib/ws-events";

export const Route = createFileRoute("/$locale/_dashboard")({
	loader: async ({ context: { queryClient }, params }) => {
		try {
			return await queryClient.ensureQueryData(meQueryOptions());
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
		} catch (error: any) {
			const status = error?.response?.status ?? error?.status;
			if (status === 401) {
				throw redirect({
					to: "/$locale/login",

					params: { locale: params.locale },
				});
			}
			throw error;
		}
	},
	component: DashboardLayout,
});

function DashboardLayout() {
	const { locale } = useParams({ from: "/$locale/_dashboard" });
	const { t } = useTranslation();
	const auth = useAuth();
	const router = useRouter();
	const [isLoggingOut, setIsLoggingOut] = useState(false);
	const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
	const resize = useSidebarWidth();
	const { data: branding } = useBrandingSettingsQuery();
	const queryClient = useQueryClient();

	const { can } = usePermissions();
	// `GET /ws` needs `pos.use`: without it the socket would only be refused.
	useAppWebSocket((event) => {
		const queryKey = ordersQueryKeyForEvent(event.type);
		if (queryKey) queryClient.invalidateQueries({ queryKey });
	}, can("pos.use"));

	useEffect(() => {
		if (branding?.app_name) {
			document.title = branding.app_name;
		}
	}, [branding?.app_name]);

	const signOut = async () => {
		await auth.logout();
		await router.navigate({
			to: "/$locale/login",
			params: { locale },
			replace: true,
		});
	};

	// True only while the toast of the latest failed guard is the live one.
	const armed = useRef(false);

	const handleLogout = async () => {
		if (isLoggingOut) return;
		setIsLoggingOut(true);
		armed.current = false;
		toast.dismiss("guard-failed");

		try {
			// Queued sales of this user block logout; an empty outbox is wiped here (#404).
			// Conflicts and other users' entries stay untouched and only warn.
			// A failed guard (also a failed chunk load) fails closed; the toast action is the explicit way out (#630).
			const counts = await import("@/offline/outbox")
				.then((m) => m.guardLogout(auth.user?.id))
				.catch(() => undefined);
			if (!counts) {
				armed.current = true;
				toast.error(t("offline.guard_failed"), {
					id: "guard-failed",
					duration: 15e3,
					action: {
						label: t("offline.skip_guard"),
						onClick: () => {
							if (!armed.current) return;
							armed.current = false;
							signOut().catch(console.error);
						},
					},
				});
				return;
			}
			const { blocking, kept } = counts;
			if (blocking) {
				toast.error(t("offline.logout_blocked", { count: blocking }), {
					id: "logout-blocked",
				});
				return;
			}
			if (kept)
				toast.error(t("offline.kept_warning", { count: kept }), {
					id: "kept-warning",
				});
			await signOut();
		} catch (error) {
			console.error("Logout UI error:", error);
		} finally {
			setIsLoggingOut(false);
		}
	};

	const { filteredMenu } = useNavigationMenu(auth.user);

	return (
		<div
			style={isSidebarCollapsed ? undefined : resize.style}
			className={cn(
				"grid h-screen w-full overflow-hidden",
				!resize.resizing && "transition-all duration-300",
				isSidebarCollapsed
					? "md:grid-cols-[80px_1fr]"
					: "md:grid-cols-[var(--sidebar-w,220px)_1fr] lg:grid-cols-[var(--sidebar-w,280px)_1fr]",
			)}
		>
			<DashboardSidebar
				t={t}
				locale={locale}
				branding={branding}
				isSidebarCollapsed={isSidebarCollapsed}
				setIsSidebarCollapsed={setIsSidebarCollapsed}
				filteredMenu={filteredMenu}
				user={auth.user}
				handleLogout={handleLogout}
				resize={resize}
			/>

			<div className="min-w-0 overflow-hidden">
				<div className="flex flex-col bg-card/50 backdrop-blur-sm overflow-hidden h-[calc(100vh)]">
					<main className="flex flex-1 flex-col gap-4 p-4 sm:p-5 lg:gap-6 lg:p-6 relative overflow-y-auto overflow-x-hidden min-w-0">
						<DashboardMobileNav
							t={t}
							locale={locale}
							branding={branding}
							filteredMenu={filteredMenu}
							user={auth.user}
							handleLogout={handleLogout}
						/>

						<div className="mt-12 md:mt-0 flex-1 min-w-0">
							<Outlet />
						</div>
					</main>
				</div>
				<OpenShiftModal />
				<CloseShiftModal />
			</div>
		</div>
	);
}
