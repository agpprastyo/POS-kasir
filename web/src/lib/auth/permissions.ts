import { type AccessUser, hasPermission, type Need } from "./access";

// Mirrors the `requirePermission()` guards in `api/src/routes/*`; the API stays the source of truth.
export const ROUTE_PERMISSIONS: Record<string, Need> = {
	"/$locale": "any",
	"/$locale/order": "pos.use",
	"/$locale/transactions": "pos.use",
	"/$locale/customers": ["data.read", "customer.read"],
	"/$locale/account": "any",
	"/$locale/product": [
		"data.read",
		"product.read",
		"product.create",
		"product.update",
		"product.delete",
	],
	"/$locale/promotions": [
		"data.read",
		"promotion.read",
		"promotion.create",
		"promotion.update",
		"promotion.delete",
	],
	// category list is read with data.read / category.read; branding with data.read (as the API); the rest of the page stays per tab
	"/$locale/settings": [
		"settings.manage",
		"data.read",
		"category.read",
		"category.create",
		"category.update",
		"category.delete",
	],
	"/$locale/users": "user.read",
	"/$locale/reports": "report.view",
	// without report.view only the own detail opens (guard also compares the path id to the session user)
	"/$locale/reports/$userId": ["pos.use", "report.view"],
	"/$locale/activity-logs": "activity_log.view",
	"/$locale/roles": "role.manage",
};

export function canAccessRoute(
	user: AccessUser | null | undefined,
	route: string,
): boolean {
	const need = ROUTE_PERMISSIONS[route];
	return !!need && hasPermission(user, need);
}
