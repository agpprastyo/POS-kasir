import { useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import {
	useLoginMutation,
	useLogoutMutation,
	useMeQuery,
} from "@/lib/api/query/auth.ts";
import type { LoginRequest, UserProfile } from "@/lib/api/types";

type AuthContextValue = {
	user: UserProfile | null;
	isAuthenticated: boolean;
	isLoading: boolean;
	login: (
		payload: LoginRequest,
		turnstileToken?: string,
	) => Promise<{ twoFactorRedirect?: boolean } | undefined>;
	logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
	const {
		data: userProfile,
		isLoading: isMeLoading,
		isError: isMeError,
	} = useMeQuery();

	const loginMutation = useLoginMutation();
	const logoutMutation = useLogoutMutation();
	const queryClient = useQueryClient();

	const value: AuthContextValue = useMemo(() => {
		const profile = userProfile ?? null;
		const isAuthenticated = !!profile && !isMeError;

		const login = async (payload: LoginRequest, turnstileToken?: string) => {
			const res = await loginMutation.mutateAsync({
				...payload,
				turnstileToken,
			});
			return res as { twoFactorRedirect?: boolean } | undefined;
		};

		const logout = async () => {
			try {
				await logoutMutation.mutateAsync(undefined);
			} catch (e) {
				console.error("Logout error (server side):", e);
			} finally {
				// Offline the sign-out call fails: still drop the device copy of the session and catalog so /login is not bounced back into this user's dashboard (#498). The outbox stays.
				await import("@/offline/catalog-cache")
					.then((m) => m.clearCatalogCache())
					.catch(() => {});
				queryClient.clear();
			}
		};

		return {
			user: profile,
			isAuthenticated,
			isLoading:
				isMeLoading || loginMutation.isPending || logoutMutation.isPending,
			login,
			logout,
		};
	}, [userProfile, isMeLoading, isMeError, loginMutation, logoutMutation]);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
	const ctx = useContext(AuthContext);
	if (!ctx) {
		throw new Error("useAuth must be used within an AuthProvider");
	}
	return ctx;
}
