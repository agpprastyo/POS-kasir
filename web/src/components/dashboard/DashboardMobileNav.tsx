import { Link } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { useEffect, useState } from "react";
import { ShiftControl } from "@/components/dashboard/ShiftControl";
import { SettingsPanel } from "@/components/SettingsPanel.tsx";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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

	useEffect(() => {
		let start: { x: number; y: number; skip: boolean } | null = null;

		const isInsideExcluded = (target: EventTarget | null) => {
			let el = target instanceof HTMLElement ? target : null;
			while (el) {
				const tag = el.tagName;
				if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
					return true;
				}
				if (!open && el.getAttribute("role") === "dialog") {
					return true;
				}
				if (
					el.scrollWidth > el.clientWidth + 1 &&
					/(auto|scroll)/.test(getComputedStyle(el).overflowX)
				) {
					return true;
				}
				el = el.parentElement;
			}
			return false;
		};

		const onTouchStart = (e: TouchEvent) => {
			if (window.innerWidth >= 768 || e.touches.length !== 1) {
				start = null;
				return;
			}
			const touch = e.touches[0];
			if (!touch) return;
			start = {
				x: touch.clientX,
				y: touch.clientY,
				skip: isInsideExcluded(e.target),
			};
		};

		const onTouchEnd = (e: TouchEvent) => {
			if (!start || e.changedTouches.length !== 1) {
				start = null;
				return;
			}
			const touch = e.changedTouches[0];
			const s = start;
			start = null;
			if (!touch) return;
			const dx = touch.clientX - s.x;
			const dy = touch.clientY - s.y;
			if (Math.abs(dx) <= 60 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
			if (!open && !s.skip && s.x >= 24 && s.x <= 80 && dx > 60) {
				setOpen(true);
			} else if (open && dx < -60) {
				setOpen(false);
			}
		};

		window.addEventListener("touchstart", onTouchStart, { passive: true });
		window.addEventListener("touchend", onTouchEnd, { passive: true });
		return () => {
			window.removeEventListener("touchstart", onTouchStart);
			window.removeEventListener("touchend", onTouchEnd);
		};
	}, [open]);

	return (
		<Sheet open={open} onOpenChange={setOpen}>
			<header className="flex h-14 shrink-0 items-center gap-3 border-b border-hairline bg-card px-4 md:hidden">
				<SheetTrigger asChild>
					<Button
						variant="outline"
						size="icon"
						className="size-11 shrink-0 bg-card focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
					>
						<Menu className="size-[18px]" />
						<span className="sr-only">{t("dashboard.toggle_nav")}</span>
					</Button>
				</SheetTrigger>
				<Link
					to="/$locale"
					params={{ locale }}
					className="flex min-w-0 items-center gap-2.5"
				>
					<img
						src={branding?.app_logo || "/logo.svg"}
						alt=""
						className="size-7 shrink-0 object-contain"
					/>
					<span className="truncate font-mono text-base font-semibold">
						{branding?.app_name || t("dashboard.brand_name")}
					</span>
				</Link>
				<Link
					to="/$locale/account"
					params={{ locale }}
					search={{ tab: "account" }}
					aria-label={t("account.title") || "Akun"}
					className="ml-auto flex size-11 shrink-0 items-center justify-center focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
				>
					<Avatar className="size-8 border border-hairline">
						<AvatarImage src={user?.avatar || undefined} alt={user?.username} />
						<AvatarFallback className="font-mono text-xs">
							{(user?.username || "U").slice(0, 2).toUpperCase()}
						</AvatarFallback>
					</Avatar>
				</Link>
			</header>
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
