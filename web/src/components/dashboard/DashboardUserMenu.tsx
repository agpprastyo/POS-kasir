import { LogOut, User as UserIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface DashboardUserMenuProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	user: any;
	isSidebarCollapsed?: boolean;
	handleLogout: () => void;
	isMobile?: boolean;
}

export function DashboardUserMenu({
	t,
	user,
	isSidebarCollapsed,
	handleLogout,
	isMobile = false,
}: DashboardUserMenuProps) {
	const userRole = user?.role;
	const userAvatar = user?.avatar;
	const userName = user?.username ?? "User";

	return (
		<div
			className={cn(
				"flex w-full items-center border border-hairline bg-card",
				isMobile
					? "flex items-center gap-4 px-2 py-2"
					: isSidebarCollapsed
						? "justify-center p-2 h-auto flex-col gap-4"
						: "justify-between gap-2 py-1 pr-1 pl-3 min-h-12",
			)}
		>
			<div className="flex min-w-0 cursor-default items-center gap-3">
				<Avatar className={cn("h-8 w-8", isSidebarCollapsed && "h-10 w-10")}>
					<AvatarImage src={userAvatar || undefined} alt={userName} />
					<AvatarFallback>
						<UserIcon className="h-4 w-4" />
					</AvatarFallback>
				</Avatar>
				{(!isSidebarCollapsed || isMobile) && (
					<div className="flex flex-col items-start truncate text-sm">
						<span className="font-semibold truncate max-w-full">
							{userName}
						</span>
						<span className="text-sm text-muted-foreground">{userRole}</span>
					</div>
				)}
			</div>

			<Button
				variant="ghost"
				size="icon"
				onClick={(e) => {
					if (!isMobile) e.stopPropagation();
					handleLogout();
				}}
				className={cn(
					"size-11 shrink-0 hover:bg-destructive/10",
					"focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring",
					isMobile && "ml-auto text-destructive",
				)}
				title={t("common.logout")}
			>
				<LogOut
					className={cn("h-4 w-4", isMobile ? "h-5 w-5" : "text-foreground")}
				/>
				<span className="sr-only">{t("common.logout")}</span>
			</Button>
		</div>
	);
}
