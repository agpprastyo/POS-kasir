import { type AccessUser, hasPermission, type Need } from "./access";

// Mirrors the `requirePermission()` guards in `api/src/routes/*`; the API stays the source of truth.
export const ROUTE_PERMISSIONS: Record<string, Need> = {
	"/$locale": "any",
	"/$locale/order": "any",
	"/$locale/transactions": "any",
	"/$locale/customers": "any",
	"/$locale/account": "any",
	"/$locale/product": ["product.write", "product.delete"],
	"/$locale/promotions": "promotion.write",
	"/$locale/settings": ["settings.manage", "category.write"],
	"/$locale/users": "user.view",
	"/$locale/reports": "report.view",
	// without report.view only the own detail opens (guard also compares the path id to the session user)
	"/$locale/reports/$userId": "any",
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
