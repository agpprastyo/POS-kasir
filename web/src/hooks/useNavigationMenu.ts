import {
	ActivityIcon,
	FileText,
	LayoutDashboard,
	Package,
	Receipt,
	Settings,
	ShieldCheck,
	ShoppingCart,
	Tag,
	User as UserIcon,
	Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AccessUser } from "@/lib/auth/access";
import { canAccessRoute } from "@/lib/auth/permissions";

export type DashboardMenuItem = {
	label: string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	icon: any;
	to: string;
};

export function useNavigationMenu(user?: AccessUser | null) {
	const { t } = useTranslation();

	const menuItems: DashboardMenuItem[] = [
		{
			label: t("sidebar.summary"),
			icon: LayoutDashboard,
			to: "/$locale",
		},
		{
			label: t("sidebar.pos"),
			icon: ShoppingCart,
			to: "/$locale/order",
		},
		{
			label: t("sidebar.transactions"),
			icon: Receipt,
			to: "/$locale/transactions",
		},
		{
			label: t("sidebar.product"),
			icon: Package,
			to: "/$locale/product",
		},
		{
			label: t("sidebar.promotions"),
			icon: Tag,
			to: "/$locale/promotions",
		},
		{
			label: t("sidebar.reports"),
			icon: FileText,
			to: "/$locale/reports",
		},
		{
			label: t("sidebar.customers", "Customers"),
			icon: Users,
			to: "/$locale/customers",
		},
		{
			label: t("sidebar.users"),
			icon: UserIcon,
			to: "/$locale/users",
		},
		{
			label: t("sidebar.settings"),
			icon: Settings,
			to: "/$locale/settings",
		},
		{
			label: t("sidebar.account"),
			icon: UserIcon,
			to: "/$locale/account",
		},
		{
			label: t("sidebar.roles"),
			icon: ShieldCheck,
			to: "/$locale/roles",
		},
		{
			label: t("sidebar.activity_logs"),
			icon: ActivityIcon,
			to: "/$locale/activity-logs",
		},
	];

	const filteredMenu = menuItems.filter((item) =>
		canAccessRoute(user, item.to),
	);

	return { menuItems, filteredMenu };
}
