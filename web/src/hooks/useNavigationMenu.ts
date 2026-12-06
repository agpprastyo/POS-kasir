import {
	ActivityIcon,
	FileText,
	LayoutDashboard,
	Package,
	Receipt,
	Settings,
	ShoppingCart,
	Tag,
	User as UserIcon,
	Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { POSKasirInternalUserRepositoryUserRole } from "@/lib/api/generated";

export type DashboardMenuItem = {
	label: string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	icon: any;
	to: string;
	allowedRoles: POSKasirInternalUserRepositoryUserRole[];
};

export function useNavigationMenu(
	userRole?: POSKasirInternalUserRepositoryUserRole,
) {
	const { t } = useTranslation();

	const menuItems: DashboardMenuItem[] = [
		{
			label: t("sidebar.summary"),
			icon: LayoutDashboard,
			to: "/$locale",
			allowedRoles: [
				POSKasirInternalUserRepositoryUserRole.UserRoleAdmin,
				POSKasirInternalUserRepositoryUserRole.UserRoleManager,
				POSKasirInternalUserRepositoryUserRole.UserRoleCashier,
			],
		},
		{
			label: t("sidebar.pos"),
			icon: ShoppingCart,
			to: "/$locale/order",
			allowedRoles: [
				POSKasirInternalUserRepositoryUserRole.UserRoleAdmin,
				POSKasirInternalUserRepositoryUserRole.UserRoleManager,
				POSKasirInternalUserRepositoryUserRole.UserRoleCashier,
			],
		},
		{
			label: t("sidebar.transactions"),
			icon: Receipt,
			to: "/$locale/transactions",
			allowedRoles: [
				POSKasirInternalUserRepositoryUserRole.UserRoleAdmin,
				POSKasirInternalUserRepositoryUserRole.UserRoleManager,
				POSKasirInternalUserRepositoryUserRole.UserRoleCashier,
			],
		},
		{
			label: t("sidebar.product"),
			icon: Package,
			to: "/$locale/product",
			allowedRoles: [
				POSKasirInternalUserRepositoryUserRole.UserRoleAdmin,
				POSKasirInternalUserRepositoryUserRole.UserRoleManager,
				POSKasirInternalUserRepositoryUserRole.UserRoleCashier,
			],
		},
		{
			label: t("sidebar.promotions"),
			icon: Tag,
			to: "/$locale/promotions",
			allowedRoles: [
				POSKasirInternalUserRepositoryUserRole.UserRoleAdmin,
				POSKasirInternalUserRepositoryUserRole.UserRoleManager,
				POSKasirInternalUserRepositoryUserRole.UserRoleCashier,
			],
		},
		{
			label: t("sidebar.reports"),
			icon: FileText,
			to: "/$locale/reports",
			allowedRoles: [POSKasirInternalUserRepositoryUserRole.UserRoleAdmin],
		},
		{
			label: t("sidebar.customers", "Customers"),
			icon: Users,
			to: "/$locale/customers",
			allowedRoles: [
				POSKasirInternalUserRepositoryUserRole.UserRoleAdmin,
				POSKasirInternalUserRepositoryUserRole.UserRoleManager,
				POSKasirInternalUserRepositoryUserRole.UserRoleCashier,
			],
		},
		{
			label: t("sidebar.users"),
			icon: UserIcon,
			to: "/$locale/users",
			allowedRoles: [
				POSKasirInternalUserRepositoryUserRole.UserRoleAdmin,
				POSKasirInternalUserRepositoryUserRole.UserRoleManager,
			],
		},
		{
			label: t("sidebar.settings"),
			icon: Settings,
			to: "/$locale/settings",
			allowedRoles: [
				POSKasirInternalUserRepositoryUserRole.UserRoleAdmin,
				POSKasirInternalUserRepositoryUserRole.UserRoleManager,
				POSKasirInternalUserRepositoryUserRole.UserRoleCashier,
			],
		},
		{
			label: t("sidebar.account"),
			icon: UserIcon,
			to: "/$locale/account",
			allowedRoles: [
				POSKasirInternalUserRepositoryUserRole.UserRoleAdmin,
				POSKasirInternalUserRepositoryUserRole.UserRoleManager,
				POSKasirInternalUserRepositoryUserRole.UserRoleCashier,
			],
		},
		{
			label: t("sidebar.activity_logs"),
			icon: ActivityIcon,
			to: "/$locale/activity-logs",
			allowedRoles: [POSKasirInternalUserRepositoryUserRole.UserRoleAdmin],
		},
	];

	const filteredMenu = menuItems.filter(
		(item) => userRole && item.allowedRoles.includes(userRole),
	);

	return { menuItems, filteredMenu };
}
