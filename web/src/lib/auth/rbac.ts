import { useAuth } from "@/context/AuthContext";
import { RBAC_RULES } from "./rbacRules";

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

/**
 * Checks if a user has access to a specific API endpoint.
 *
 * @param role - The user's role.
 * @param method - The HTTP method of the endpoint.
 * @param path - The path of the endpoint (must match the key in RBAC_RULES).
 * @returns true if access is allowed, false otherwise.
 */
export function hasApiAccess(
	role: string | undefined | null,
	method: HttpMethod,
	path: string,
): boolean {
	if (!role) return false;

	const key = `${method.toUpperCase()} ${path}`;
	const allowedRoles = RBAC_RULES[key];

	// Default deny: a key missing from RBAC_RULES (mirror of the Worker guards) is not callable.
	if (!allowedRoles) return false;

	// ponytail: super_admin (#356) acts as admin in stage-1 web until #357.
	return allowedRoles.includes(role === "super_admin" ? "admin" : role);
}

export function useRBAC() {
	const { user } = useAuth();

	const canAccessApi = (method: HttpMethod, path: string) => {
		return hasApiAccess(user?.role, method, path);
	};

	return {
		canAccessApi,
		role: user?.role,
	};
}
