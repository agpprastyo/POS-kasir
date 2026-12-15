export type Role = "admin" | "manager" | "cashier";

const ALL: Role[] = ["admin", "manager", "cashier"];
const MANAGER_UP: Role[] = ["admin", "manager"];

// Mirrors `requireRole()` guards in `api/src/routes/*`; the API stays the source of truth.
export const ROUTE_ROLES: Record<string, Role[]> = {
	"/$locale": ALL,
	"/$locale/order": ALL,
	"/$locale/transactions": ALL,
	"/$locale/customers": ALL,
	"/$locale/account": ALL,
	"/$locale/product": MANAGER_UP,
	"/$locale/promotions": MANAGER_UP,
	"/$locale/settings": MANAGER_UP,
	"/$locale/users": MANAGER_UP,
	"/$locale/reports": MANAGER_UP,
	// cashier may open only their own detail (guard also compares the path id to the session user)
	"/$locale/reports/$userId": ALL,
	"/$locale/activity-logs": ["admin"],
};

export function canAccessRoute(
	role: string | undefined | null,
	route: string,
): boolean {
	if (!role) return false;
	const allowed = ROUTE_ROLES[route];
	// ponytail: stage-1 web knows only admin|manager|cashier; super_admin (#356)
	// acts as admin here until stage 2 (#357) switches web to permissions.
	const effective = role === "super_admin" ? "admin" : role;
	return !!allowed && (allowed as string[]).includes(effective);
}
