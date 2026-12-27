import { Link } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { useState } from "react";
import { ShiftControl } from "@/components/dashboard/ShiftControl";
import { SettingsPanel } from "@/components/SettingsPanel.tsx";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import { APP_VERSION_LABEL } from "@/lib/config";
import { cn } from "@/lib/utils";
import { DashboardUserMenu } from "./DashboardUserMenu";

interface DashboardMobileNavProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	locale: string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	branding: any;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	filteredMenu: any[];
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	user: any;
	handleLogout: () => void;
}

export function DashboardMobileNav({
	t,
	locale,
	branding,
	filteredMenu,
	user,
	handleLogout,
}: DashboardMobileNavProps) {
	const [open, setOpen] = useState(false);
	return (
		<Sheet open={open} onOpenChange={setOpen}>
			<SheetTrigger asChild>
				<Button
					variant="outline"
					size="icon"
					className="absolute left-4 top-4 z-10 size-11 shrink-0 bg-card md:hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
				>
					<Menu className="h-5 w-5" />
					<span className="sr-only">{t("dashboard.toggle_nav")}</span>
				</Button>
			</SheetTrigger>
			<SheetContent
				side="left"
				aria-describedby={undefined}
				className="flex flex-col p-0 w-[280px] gap-0"
			>
				{/* Header */}
				<SheetHeader className="p-4 pr-14 pb-3 border-b border-hairline">
					<SheetTitle className="sr-only">{t("common.navigation")}</SheetTitle>
					<Link
						to="/$locale"
						// biome-ignore lint/suspicious/noExplicitAny: legacy any
						params={{ locale } as any}
						onClick={() => setOpen(false)}
						className="flex min-h-11 items-center gap-3 font-heading font-bold"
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
						<span className="font-mono text-sm font-semibold tracking-tight">
							{branding?.app_name || t("dashboard.brand_name")}
						</span>
					</Link>
				</SheetHeader>

				{/* Controls */}
				<div className="px-4 py-3 space-y-2 border-b border-hairline">
					<SettingsPanel />
					<ShiftControl />
				</div>

				{/* Navigation - scrollable */}
				<nav className="flex-1 overflow-y-auto py-3 px-3">
					<div className="grid gap-1">
						{filteredMenu.map((item) => (
							<Link
								key={item.to}
								to={item.to}
								// biome-ignore lint/suspicious/noExplicitAny: legacy any
								params={{ locale } as any}
								activeOptions={{ exact: item.to === "/$locale" }}
								onClick={() => setOpen(false)}
								className={cn(
									"flex min-h-11 items-center gap-3 px-3 py-2.5 text-sm font-medium text-foreground transition-colors",
									"hover:bg-accent",
									"[&.active]:bg-brand [&.active]:text-on-brand",
									"focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring",
								)}
							>
								<item.icon className="h-[18px] w-[18px]" />
								{item.label}
							</Link>
						))}
					</div>
				</nav>

				{/* Footer */}
				<div className="mt-auto p-3 border-t border-hairline">
					<p className="px-1 pb-2 text-xs text-muted-foreground">
						{APP_VERSION_LABEL}
					</p>
					<DashboardUserMenu
						t={t}
						user={user}
						handleLogout={handleLogout}
						isMobile={true}
					/>
				</div>
			</SheetContent>
		</Sheet>
	);
}
