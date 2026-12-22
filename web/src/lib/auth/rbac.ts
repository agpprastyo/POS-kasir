import { useAuth } from "@/context/AuthContext";
import { type AccessUser, hasPermission, type Need } from "./access";
import { RBAC_RULES } from "./rbacRules";

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

/**
 * Checks if a user may call a specific API endpoint.
 *
 * @param path - The path of the endpoint (must match the key in RBAC_RULES).
 * @returns true if access is allowed, false otherwise.
 */
export function hasApiAccess(
	user: AccessUser | null | undefined,
	method: HttpMethod,
	path: string,
): boolean {
	const need = RBAC_RULES[`${method.toUpperCase()} ${path}`];
	// Default deny: a key missing from RBAC_RULES (mirror of the Worker guards) is not callable.
	return !!need && hasPermission(user, need);
}

export function usePermissions() {
	const { user } = useAuth();
	return {
		can: (need: Need) => hasPermission(user, need),
		role: user?.role,
	};
}

export function useRBAC() {
	const { user } = useAuth();

	const canAccessApi = (method: HttpMethod, path: string) =>
		hasApiAccess(user, method, path);

	return {
		canAccessApi,
		role: user?.role,
	};
}
