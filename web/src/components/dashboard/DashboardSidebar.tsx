import { Link } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { DashboardUserMenu } from "@/components/dashboard/DashboardUserMenu";
import { ShiftControl } from "@/components/dashboard/ShiftControl";
import { SettingsPanel } from "@/components/SettingsPanel.tsx";
import { Button } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import {
	SIDEBAR_MAX,
	SIDEBAR_MIN,
	type useSidebarWidth,
} from "@/hooks/useSidebarWidth";
import { APP_VERSION_LABEL } from "@/lib/config";
import { cn } from "@/lib/utils";

interface DashboardSidebarProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	locale: string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	branding: any;
	isSidebarCollapsed: boolean;
	setIsSidebarCollapsed: (collapsed: boolean) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	filteredMenu: any[];
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	user: any;
	handleLogout: () => void;
	resize: ReturnType<typeof useSidebarWidth>;
}

export function DashboardSidebar({
	t,
	locale,
	branding,
	isSidebarCollapsed,
	setIsSidebarCollapsed,
	filteredMenu,
	user,
	handleLogout,
	resize,
}: DashboardSidebarProps) {
	return (
		<div ref={resize.ref} className="relative hidden md:block">
			<div className="flex h-full max-h-screen flex-col gap-2 border-r border-hairline bg-sidebar">
				{/* Logo */}
				<div
					className={cn(
						"flex h-16 items-center px-5",
						isSidebarCollapsed ? "justify-center" : "justify-between",
					)}
				>
					<Link
						to="/$locale"
						// biome-ignore lint/suspicious/noExplicitAny: legacy any
						params={{ locale } as any}
						className={cn(
							"flex min-h-11 items-center gap-3 font-heading font-bold",
							isSidebarCollapsed && "hidden",
						)}
					>
						{branding?.app_logo ? (
							<img
								src={branding.app_logo}
								alt={t("settings.branding.logo")}
								className="h-9 w-9 object-contain"
							/>
						) : (
							<img src="/logo.svg" alt="" className="h-9 w-9" />
						)}
						<span className="font-mono text-xl font-semibold truncate tracking-tight">
							{branding?.app_name || t("dashboard.brand_name")}
						</span>
					</Link>
					<Button
						variant="ghost"
						size="icon"
						onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
						className="size-11 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
					>
						<Menu className="h-4 w-4" />
						<span className="sr-only">{t("common.toggle_sidebar")}</span>
					</Button>
				</div>

				{/* Navigation */}
				<div className="flex-1 py-2">
					<TooltipProvider delayDuration={0}>
						<nav className="grid items-start px-3 text-sm font-medium gap-1">
							{filteredMenu.map((item) => (
								<Tooltip key={item.to}>
									<TooltipTrigger asChild>
										<Link
											to={item.to}
											// biome-ignore lint/suspicious/noExplicitAny: legacy any
											params={{ locale } as any}
											activeOptions={{ exact: item.to === "/$locale" }}
											className={cn(
												"flex min-h-11 items-center gap-3 px-3 py-2.5 text-foreground transition-colors",
												"hover:bg-accent",
												"[&.active]:bg-brand [&.active]:text-on-brand",
												"focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring",
												isSidebarCollapsed && "justify-center px-2",
											)}
										>
											<item.icon
												className={cn(
													"h-[18px] w-[18px]",
													isSidebarCollapsed ? "h-5 w-5" : "",
												)}
											/>
											{!isSidebarCollapsed && <span>{item.label}</span>}
										</Link>
									</TooltipTrigger>
									{isSidebarCollapsed && (
										<TooltipContent side="right">{item.label}</TooltipContent>
									)}
								</Tooltip>
							))}
						</nav>
					</TooltipProvider>
				</div>

				{/* Bottom section */}
				<div
					className={cn("mt-auto p-4 space-y-3", isSidebarCollapsed && "p-2")}
				>
					{!isSidebarCollapsed && (
						<>
							<div className="hidden md:block">
								<SettingsPanel />
							</div>
							<div className="hidden md:block">
								<ShiftControl />
							</div>
							<p className="text-xs text-muted-foreground">
								{APP_VERSION_LABEL}
							</p>
						</>
					)}

					<DashboardUserMenu
						t={t}
						user={user}
						isSidebarCollapsed={isSidebarCollapsed}
						handleLogout={handleLogout}
					/>
				</div>
			</div>
			{!isSidebarCollapsed && (
				// biome-ignore lint/a11y/useSemanticElements: <hr> cannot be focusable or take pointer capture
				<div
					role="separator"
					aria-orientation="vertical"
					aria-label={t("sidebar.resize")}
					aria-valuenow={resize.value}
					aria-valuemin={SIDEBAR_MIN}
					aria-valuemax={SIDEBAR_MAX}
					tabIndex={0}
					onPointerDown={resize.onPointerDown}
					onPointerMove={resize.onPointerMove}
					onPointerUp={resize.onPointerUp}
					onPointerCancel={resize.onPointerUp}
					onKeyDown={resize.onKeyDown}
					className={cn(
						"absolute inset-y-0 right-0 z-10 w-2 cursor-col-resize touch-none hover:bg-brand/30",
						"focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring",
						resize.resizing && "bg-brand/30",
					)}
				/>
			)}
		</div>
	);
}
