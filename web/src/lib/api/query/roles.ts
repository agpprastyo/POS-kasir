import type { ErrorEnvelope, Role } from "@pos-kasir/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { unwrap } from "@/lib/api/adapters";
import { http } from "@/lib/api/client.ts";
import { useRBAC } from "@/lib/auth/rbac";
import type { HttpError } from "../http";

export const rolesListQueryOptions = () =>
	queryOptions<Role[], HttpError<ErrorEnvelope>>({
		queryKey: ["roles", "list"],
		queryFn: async () => unwrap(await http.get("/roles")),
	});

export const useRolesQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/roles");
	const query = useQuery({ ...rolesListQueryOptions(), enabled: isAllowed });
	return { ...query, isAllowed };
};
