import type { Me } from "@lokakas/shared";
import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { unwrap } from "@/lib/api/adapters";
import { isNetworkError } from "@/lib/api/errors";
import i18n from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { authHttp, http } from "../../api/client.ts";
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

// A logout whose /sign-out got no answer (offline) leaves the httpOnly cookie valid on the server. This
// device-level marker (no secrets) makes the app act logged out and retries /sign-out until it lands (#498).
const PENDING_SIGN_OUT = "pendingSignOut";
const SIGN_OUT_TIMEOUT_MS = 5000;
const hasPendingSignOut = () => {
	try {
		return localStorage.getItem(PENDING_SIGN_OUT) === "1";
	} catch {
		return false;
	}
};
const setPendingSignOut = (on: boolean) => {
	try {
		if (on) localStorage.setItem(PENDING_SIGN_OUT, "1");
		else localStorage.removeItem(PENDING_SIGN_OUT);
	} catch {
		// private mode: nothing to persist, the next online logout still works
	}
};

// Only JSON is an answer: a captive portal's 200 HTML must neither count as signed out nor clear the marker (#577).
const postSignOut = async () => {
	const res = await authHttp.post(
		"/sign-out",
		{},
		{ signal: AbortSignal.timeout(SIGN_OUT_TIMEOUT_MS) },
	);
	if (typeof res.data !== "object")
		throw new HttpError("Network Error", undefined, { url: "/sign-out" });
	return res;
};

let flushing: Promise<boolean> | undefined;
/** Ends the server session an offline logout left alive. True when nothing is pending any more. */
export function flushPendingSignOut(): Promise<boolean> {
	if (!hasPendingSignOut()) return Promise.resolve(true);
	// Same 5 s cut as the logout call: the /login loader awaits this, lie-fi must not hang it (#546).
	flushing ??= postSignOut()
		.then(
			() => true,
			// 401 = the session is already gone
			(e) => e?.response?.status === 401,
		)
		.then((done) => {
			if (done) setPendingSignOut(false);
			return done;
		})
		.finally(() => {
			flushing = undefined;
		});
	return flushing;
}
if (typeof window !== "undefined")
	addEventListener("online", () => void flushPendingSignOut());

// --- QUERY: current user (/api/auth/get-session) ---
export const meQueryOptions = () =>
	queryOptions<UserProfile, HttpError<ApiErrorResponse>>({
		queryKey: ["auth", "me"],
		queryFn: async () => {
			const { withCatalogCache, clearCatalogCache, CATALOG_STALE_MS } =
				await import("@/offline/catalog-cache");
			// Signed out on this device but the server may not know yet: never serve or trust a session.
			if (!(await flushPendingSignOut())) {
				await clearCatalogCache();
				throw new HttpError("Unauthorized", {
					status: 401,
					headers: {},
					data: { error: "Unauthorized" },
				});
			}
			let degraded = false;
			try {
				// No server answer (network down, captive portal HTML) serves the last session user from the device (#498, TTL as the catalog); a server answer never does.
				return await withCatalogCache(
					"session",
					async () => {
						// Parallel with /me; its outcome is read only once the session says someone is signed in.
						const mePromise = http
							.get("/me")
							.then((r) => unwrap(r) as Me | undefined)
							.catch((e: HttpError) => e);
						const res = await authHttp.get("/get-session");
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
						const profile = mapBetterAuthUser(user);
						// `/me` is the source of the role name and permissions (read fresh from the role row); get-session carries the role name too (resolved from `roles`).
						const me = await mePromise;
						if (me instanceof Error) {
							const status = (me as HttpError).response?.status;
							// 401 = signed out. An answer without a verdict (network, portal HTML) falls back to the device copy.
							if (status === 401 || status === undefined) throw me;
							// 5xx / 429 / 403: keep the session, show only the shared pages (default deny).
							profile.permissions = [];
							degraded = true;
							return profile;
						}
						if (me?.role) profile.role = me.role;
						profile.roleId = me?.roleId;
						profile.permissions = me?.permissions ?? [];
						return profile;
					},
					CATALOG_STALE_MS,
					// A degraded profile (no permissions) must not replace the good copy kept for offline.
					() => !degraded,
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
			const res = await authHttp.post(
				"/sign-in/email",
				{ email: body.email, password: body.password },
				body.turnstileToken
					? { headers: { "cf-turnstile-response": body.turnstileToken } }
					: undefined,
			);
			return res.data;
		},
		onSuccess: async (data) => {
			if ((data as { twoFactorRedirect?: boolean })?.twoFactorRedirect) {
				return;
			}
			// The new session replaces the old cookie: a pending sign-out must not kill it.
			setPendingSignOut(false);
			await qc.invalidateQueries({ queryKey: ["auth", "me"] });
			// Same-SPA login does not reload, so the app-load trigger would not fire (#403).
			void import("@/offline/queue").then((q) => q.syncNow()).catch(() => {});
		},
	});
};

// --- TWO-FACTOR AUTH (#592) ---
export interface EnableTwoFactorResponse {
	totpURI: string;
	backupCodes: string[];
}

export const useEnableTwoFactorMutation = () => {
	return useMutation<
		EnableTwoFactorResponse,
		HttpError<ApiErrorResponse>,
		{ password: string }
	>({
		mutationFn: async (body) => {
			const res = await authHttp.post("/two-factor/enable", body);
			return res.data;
		},
	});
};

export const useVerifyTotpMutation = () => {
	const qc = useQueryClient();
	return useMutation<unknown, HttpError<ApiErrorResponse>, { code: string }>({
		mutationFn: async (body) => {
			const res = await authHttp.post("/two-factor/verify-totp", {
				code: body.code,
				trustDevice: false,
			});
			return res.data;
		},
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["auth", "me"] });
		},
	});
};

export const useVerifyBackupCodeMutation = () => {
	const qc = useQueryClient();
	return useMutation<unknown, HttpError<ApiErrorResponse>, { code: string }>({
		mutationFn: async (body) => {
			const res = await authHttp.post("/two-factor/verify-backup-code", {
				code: body.code,
				trustDevice: false,
			});
			return res.data;
		},
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["auth", "me"] });
		},
	});
};

export const useDisableTwoFactorMutation = () => {
	const qc = useQueryClient();
	return useMutation<
		unknown,
		HttpError<ApiErrorResponse>,
		{ password: string }
	>({
		mutationFn: async (body) => {
			const res = await authHttp.post("/two-factor/disable", body);
			return res.data;
		},
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["auth", "me"] });
		},
	});
};

export const useGenerateBackupCodesMutation = () => {
	return useMutation<
		{ backupCodes: string[] },
		HttpError<ApiErrorResponse>,
		{ password: string }
	>({
		mutationFn: async (body) => {
			const res = await authHttp.post(
				"/two-factor/generate-backup-codes",
				body,
			);
			return res.data;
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
			try {
				// Lie-fi (Wi-Fi without internet) has no fetch timeout: give up after 5 s, the marker below retries (#546).
				const res = await postSignOut();
				setPendingSignOut(false);
				return res.data;
			} catch (e) {
				// No answer or a server error: the cookie may still be valid, retry later.
				if ((e as HttpError)?.response?.status !== 401) setPendingSignOut(true);
				throw e;
			}
		},
		onSuccess: async () => {
			qc.setQueryData(["auth", "me"], null);
			// Cached catalog must not outlive the session (#317).
			const { clearCatalogCache } = await import("@/offline/catalog-cache");
			await clearCatalogCache();
			await qc.invalidateQueries({ queryKey: ["auth", "me"] });
		},
		onError: (error: HttpError<ApiErrorResponse>) => {
			// No answer (offline, timeout): the local logout still succeeds, nothing to report (#546).
			if (isNetworkError(error)) return;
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
			const res = await authHttp.post("/update-user", {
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
			const res = await authHttp.post("/change-password", {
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

// --- MUTATION: Request Password Reset (/api/auth/request-password-reset) ---
export const useRequestPasswordResetMutation = () => {
	return useMutation<
		{ status?: boolean; message?: string },
		HttpError<ApiErrorResponse>,
		{ email: string; redirectTo: string; turnstileToken?: string }
	>({
		mutationKey: ["auth", "request-password-reset"],
		mutationFn: async ({ email, redirectTo, turnstileToken }) => {
			const res = await authHttp.post(
				"/request-password-reset",
				{ email, redirectTo },
				turnstileToken
					? { headers: { "cf-turnstile-response": turnstileToken } }
					: undefined,
			);
			return res.data;
		},
	});
};

// --- MUTATION: Reset Password (/api/auth/reset-password) ---
export const useResetPasswordMutation = () => {
	return useMutation<
		{ status?: boolean },
		HttpError<ApiErrorResponse>,
		{ token: string; newPassword: string }
	>({
		mutationKey: ["auth", "reset-password"],
		mutationFn: async ({ token, newPassword }) => {
			const res = await authHttp.post("/reset-password", {
				token,
				newPassword,
			});
			return res.data;
		},
	});
};
