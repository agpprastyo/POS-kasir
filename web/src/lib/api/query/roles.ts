import type {
	ErrorEnvelope,
	Role,
	RoleCreate,
	RoleUpdate,
} from "@pos-kasir/shared";
import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { unwrap } from "@/lib/api/adapters";
import { http } from "@/lib/api/client.ts";
import { apiErrorMessage } from "@/lib/api/errors";
import { useRBAC } from "@/lib/auth/rbac";
import i18n from "@/lib/i18n";
import { toast } from "@/lib/toast";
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

type Vars =
	| { kind: "create"; body: RoleCreate }
	| { kind: "update"; id: string; body: RoleUpdate }
	| { kind: "delete"; id: string };

// One mutation for create / update / delete: refreshes the role list and the user list (role names).
export const useRoleMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/roles");
	const mutation = useMutation<unknown, HttpError, Vars>({
		mutationKey: ["roles", "save"],
		mutationFn: async (v) =>
			unwrap(
				v.kind === "delete"
					? await http.delete(`/roles/${encodeURIComponent(v.id)}`)
					: v.kind === "update"
						? await http.put(`/roles/${encodeURIComponent(v.id)}`, v.body)
						: await http.post("/roles", v.body),
			),
		onSuccess: async (_, v) => {
			await qc.invalidateQueries({ queryKey: ["roles"] });
			await qc.invalidateQueries({ queryKey: ["users"] });
			toast.success(i18n.t(`roles.messages.${v.kind}_success`));
		},
		onError: (error) =>
			toast.error(apiErrorMessage(error) ?? i18n.t("roles.messages.failed")),
	});
	return { ...mutation, isAllowed };
};
