import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import i18n from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { authAxiosInstance } from "../../api/client.ts";
import { HttpError } from "../http";
import type {
	ApiErrorResponse,
	LoginRequest,
	LoginResponse,
	UpdatePasswordRequest,
	UserProfile,
} from "../types";

// biome-ignore lint/suspicious/noExplicitAny: legacy any
function mapBetterAuthUser(user: any): UserProfile {
	return {
		id: user.id,
		name: user.name ?? user.email,
		username: user.username ?? user.email,
		email: user.email,
		role: user.role ?? "cashier",
		avatar: user.image ?? user.avatar ?? "",
		is_active: user.isActive ?? user.is_active ?? true,
		created_at: user.createdAt ?? "",
		updated_at: user.updatedAt ?? "",
	} as UserProfile;
}

// --- QUERY: current user (/api/auth/get-session) ---
export const meQueryOptions = () =>
	queryOptions<UserProfile, HttpError<ApiErrorResponse>>({
		queryKey: ["auth", "me"],
		queryFn: async () => {
			const { withCatalogCache, clearCatalogCache, CATALOG_STALE_MS } =
				await import("@/offline/catalog-cache");
			try {
				// No server answer (network down, captive portal HTML) serves the last session user from the device (#498, TTL as the catalog); a server answer never does.
				return await withCatalogCache(
					"session",
					async () => {
						const res = await authAxiosInstance.get("/get-session");
						// Only JSON is a verdict: Better Auth answers `null` when signed out. Anything else (portal HTML) is no answer.
						if (typeof res.data !== "object")
							throw new HttpError("Network Error", undefined, {
								url: "/get-session",
							});
						const user = res.data?.user;
						if (!user) {
							throw new HttpError("Unauthorized", {
								status: 401,
								headers: {},
								data: { error: "Unauthorized" },
							});
						}
						return mapBetterAuthUser(user);
					},
					CATALOG_STALE_MS,
				);
				// biome-ignore lint/suspicious/noExplicitAny: legacy any
			} catch (error: any) {
				if (error?.response?.status === 401) await clearCatalogCache();
				throw error;
			}
		},
		retry: false,
		staleTime: 1000 * 60 * 5,
		// Offline (in-session, no reload) the default would pause the fetch forever, hanging route loaders (#498).
		networkMode: "always",
	});

export const useMeQuery = () => {
	return useQuery(meQueryOptions());
};

// --- MUTATION: login (/api/auth/sign-in/email) ---
export const useLoginMutation = () => {
	const qc = useQueryClient();

	return useMutation<
		LoginResponse,
		HttpError<ApiErrorResponse>,
		LoginRequest & { turnstileToken?: string }
	>({
		mutationKey: ["auth", "login"],
		mutationFn: async (body) => {
			const res = await authAxiosInstance.post(
				"/sign-in/email",
				{ email: body.email, password: body.password },
				body.turnstileToken
					? { headers: { "cf-turnstile-response": body.turnstileToken } }
					: undefined,
			);
			return res.data;
		},
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["auth", "me"] });
			// Same-SPA login does not reload, so the app-load trigger would not fire (#403).
			void import("@/offline/queue").then((q) => q.syncNow()).catch(() => {});
		},
	});
};

// --- MUTATION: logout (/api/auth/sign-out) ---
export const useLogoutMutation = () => {
	const qc = useQueryClient();

	return useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		HttpError<ApiErrorResponse>,
		void
	>({
		mutationKey: ["auth", "logout"],
		// A paused mutation would make offline logout do nothing (#498).
		networkMode: "always",
		mutationFn: async () => {
			const res = await authAxiosInstance.post("/sign-out", {});
			return res.data;
		},
		onSuccess: async () => {
			qc.setQueryData(["auth", "me"], null);
			// Cached catalog must not outlive the session (#317).
			const { clearCatalogCache } = await import("@/offline/catalog-cache");
			await clearCatalogCache();
			await qc.invalidateQueries({ queryKey: ["auth", "me"] });
		},
		onError: (error: HttpError<ApiErrorResponse>) => {
			const msg = error.response?.data?.error || "Unknown error";
			toast.error(i18n.t("auth.logout_failed", { message: msg }));
		},
	});
};

// --- MUTATION: Update Avatar (Better Auth /update-user) ---
export const useUpdateAvatarMutation = () => {
	const qc = useQueryClient();

	return useMutation<UserProfile, HttpError<ApiErrorResponse>, File>({
		mutationKey: ["auth", "update-avatar"],
		mutationFn: async (file) => {
			const dataUrl = await new Promise<string>((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(String(reader.result));
				reader.onerror = () => reject(reader.error);
				reader.readAsDataURL(file);
			});
			const res = await authAxiosInstance.post("/update-user", {
				image: dataUrl,
			});
			return mapBetterAuthUser(res.data?.user ?? res.data);
		},
		onSuccess: (newData) => {
			qc.setQueryData(["auth", "me"], newData);
			return qc.invalidateQueries({ queryKey: ["auth", "me"] });
		},
		onError: (error: HttpError<ApiErrorResponse>) => {
			const msg = error.response?.data?.error || "Unknown error";
			toast.error(i18n.t("auth.update_avatar_failed", { message: msg }));
		},
	});
};

// --- MUTATION: Update Password (/api/auth/change-password) ---
export const useUpdatePasswordMutation = () => {
	return useMutation<
		// biome-ignore lint/suspicious/noExplicitAny: legacy any
		any,
		HttpError<ApiErrorResponse>,
		UpdatePasswordRequest
	>({
		mutationKey: ["auth", "update-password"],
		mutationFn: async (payload) => {
			const res = await authAxiosInstance.post("/change-password", {
				// biome-ignore lint/suspicious/noExplicitAny: legacy any
				currentPassword:
					// biome-ignore lint/suspicious/noExplicitAny: legacy any
					(payload as any).currentPassword ??
					// biome-ignore lint/suspicious/noExplicitAny: legacy any
					(payload as any).old_password ??
					// biome-ignore lint/suspicious/noExplicitAny: legacy any
					(payload as any).oldPassword,
				// biome-ignore lint/suspicious/noExplicitAny: legacy any
				newPassword:
					// biome-ignore lint/suspicious/noExplicitAny: legacy any
					(payload as any).newPassword ?? (payload as any).new_password,
			});
			return res.data;
		},
		onSuccess: async () => {
			toast.success(i18n.t("auth.update_password_success"));
		},
		onError: (error: HttpError<ApiErrorResponse>) => {
			const msg = error.response?.data?.error || "Unknown error";
			toast.error(i18n.t("auth.update_password_failed", { message: msg }));
		},
	});
};
