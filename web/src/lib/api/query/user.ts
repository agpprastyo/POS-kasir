import type {
	ErrorEnvelope,
	UserCreate,
	UserRole,
	UserUpdate,
} from "@pos-kasir/shared";
import {
	keepPreviousData,
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useRBAC } from "@/lib/auth/rbac";
import i18n from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { axiosInstance, usersApi } from "../../api/client.ts";
import { toUser, toUserList, type UserView, unwrap } from "../adapters";
import type { HttpError } from "../http";

/** Pengguna seperti yang dibaca komponen (hasil `toUser` dari baris `User` shared). */
export type User = UserView;
export type UserListResponse = ReturnType<typeof toUserList>;

export type UsersListParams = {
	page?: number;
	limit?: number;
	search?: string;
	role?: UserRole;
	status?: "active" | "deleted" | "all";
};

// --- QUERY: Get All Users (/api/v1/users) ---
export const usersListQueryOptions = (params?: UsersListParams) =>
	queryOptions<UserListResponse, HttpError<ErrorEnvelope>>({
		queryKey: ["users", "list", params],
		retryOnMount: false,
		queryFn: async () => {
			const res = await usersApi.usersGet();
			return toUserList(unwrap(res), params);
		},
		placeholderData: keepPreviousData,
	});

export const useUsersListQuery = (params?: UsersListParams) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/users");
	const query = useQuery({
		...usersListQueryOptions(params),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

// --- QUERY: Get User By ID (/api/v1/users/{id}) ---
export const userDetailQueryOptions = (id: string) =>
	queryOptions<User, HttpError<ErrorEnvelope>>({
		queryKey: ["users", "detail", id],
		queryFn: async () => {
			const res = await usersApi.usersIdGet(id);
			return toUser(unwrap(res));
		},
		enabled: !!id,
	});

export const useUserDetailQuery = (id: string) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/users/{id}");
	const defaultOptions = userDetailQueryOptions(id);
	const query = useQuery({
		...defaultOptions,
		enabled: defaultOptions.enabled !== false ? isAllowed : false,
	});
	return { ...query, isAllowed };
};

export const useCreateUserMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/users");

	return {
		...useMutation({
			mutationKey: ["users", "create"],
			mutationFn: async (body: UserCreate) => {
				const res = await axiosInstance.post("/users", body);
				return toUser(unwrap(res));
			},
			onSuccess: async () => {
				await qc.invalidateQueries({ queryKey: ["users", "list"] });
				toast.success(i18n.t("users.messages.create_success"));
			},
			onError: (error: HttpError<ErrorEnvelope>) => {
				const msg = error.response?.data?.message || "Unknown error";
				toast.error(i18n.t("users.messages.create_failed", { message: msg }));
			},
		}),
		isAllowed,
	};
};

export const useUpdateUserMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/users/{id}");

	return {
		...useMutation({
			mutationKey: ["users", "update"],
			mutationFn: async ({ id, body }: { id: string; body: UserUpdate }) => {
				const res = await axiosInstance.put(
					`/users/${encodeURIComponent(id)}`,
					body,
				);
				return toUser(unwrap(res));
			},
			onSuccess: async (data) => {
				await qc.invalidateQueries({ queryKey: ["users", "list"] });
				await qc.invalidateQueries({ queryKey: ["users", "detail", data.id] });
				toast.success(i18n.t("users.messages.update_success"));
			},
			onError: (error: HttpError<ErrorEnvelope>) => {
				const msg = error.response?.data?.message || "Unknown error";
				toast.error(i18n.t("users.messages.update_failed", { message: msg }));
			},
		}),
		isAllowed,
	};
};

export const useDeleteUserMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("DELETE", "/users/{id}");

	return {
		...useMutation({
			mutationKey: ["users", "delete"],
			mutationFn: async (id: string) => {
				const res = await usersApi.usersIdDelete(id);
				return unwrap(res);
			},
			onSuccess: async () => {
				await qc.invalidateQueries({ queryKey: ["users", "list"] });
				toast.success(i18n.t("users.messages.delete_success"));
			},
			onError: (error: HttpError<ErrorEnvelope>) => {
				const msg = error.response?.data?.message || "Unknown error";
				toast.error(i18n.t("users.messages.delete_failed", { message: msg }));
			},
		}),
		isAllowed,
	};
};

export const useToggleUserStatusMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/users/{id}/toggle-status");

	return {
		...useMutation({
			mutationKey: ["users", "toggle"],
			mutationFn: async (id: string) => {
				const res = await usersApi.usersIdToggleStatusPost(id);
				return unwrap(res);
			},
			onSuccess: async (_, id) => {
				await qc.invalidateQueries({ queryKey: ["users", "list"] });
				await qc.invalidateQueries({ queryKey: ["users", "detail", id] });
				toast.success(i18n.t("users.messages.update_status_success"));
			},
			onError: (error: HttpError<ErrorEnvelope>) => {
				console.error("Masuk ke onError Mutation:", error);

				const errorMessage = error.response?.data?.message || "Unknown error";
				toast.error(
					i18n.t("users.messages.update_status_failed", {
						message: errorMessage,
					}),
				);
			},
		}),
		isAllowed,
	};
};
