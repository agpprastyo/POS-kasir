import { useMutation, useQuery, useQueryClient, queryOptions } from '@tanstack/react-query'
import { authAxiosInstance } from "../../api/client.ts";
import {
    InternalUserLoginRequest,
    InternalUserUpdatePasswordRequest,
    InternalUserProfileResponse,
    InternalUserLoginResponse,
    POSKasirInternalCommonErrorResponse
} from "@/lib/api/generated";
import { AxiosError } from "axios";
import { toast } from "sonner";
import i18n from "@/lib/i18n";

function mapBetterAuthUser(user: any): InternalUserProfileResponse {
    return {
        id: user.id,
        name: user.name ?? user.email,
        username: user.username ?? user.email,
        email: user.email,
        role: user.role ?? 'cashier',
        avatar: user.image ?? user.avatar ?? '',
        is_active: user.isActive ?? user.is_active ?? true,
        created_at: user.createdAt ?? '',
        updated_at: user.updatedAt ?? '',
    } as InternalUserProfileResponse;
}

// --- QUERY: current user (/api/auth/get-session) ---
export const meQueryOptions = () =>
    queryOptions<
        InternalUserProfileResponse,
        AxiosError<POSKasirInternalCommonErrorResponse>
    >({
        queryKey: ['auth', 'me'],
        queryFn: async () => {
            const res = await authAxiosInstance.get('/get-session')
            const user = res.data?.user
            if (!user) {
                throw new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', undefined, undefined, {
                    status: 401,
                    statusText: 'Unauthorized',
                    headers: {},
                    config: res.config,
                    data: { error: 'Unauthorized' },
                })
            }
            return mapBetterAuthUser(user)
        },
        retry: false,
        staleTime: 1000 * 60 * 5,
    })

export const useMeQuery = () => {
    return useQuery(meQueryOptions());
}


// --- MUTATION: login (/api/auth/sign-in/email) ---
export const useLoginMutation = () => {
    const qc = useQueryClient()

    return useMutation<
        InternalUserLoginResponse,
        AxiosError<POSKasirInternalCommonErrorResponse>,
        InternalUserLoginRequest
    >({
        mutationKey: ['auth', 'login'],
        mutationFn: async (body) => {
            const res = await authAxiosInstance.post('/sign-in/email', {
                email: body.email,
                password: body.password,
            })
            return res.data;
        },
        onSuccess: async () => {
            await qc.invalidateQueries({ queryKey: ['auth', 'me'] })
        },
    })
}


// --- MUTATION: logout (/api/auth/sign-out) ---
export const useLogoutMutation = () => {
    const qc = useQueryClient()

    return useMutation<
        any,
        AxiosError<POSKasirInternalCommonErrorResponse>,
        void
    >({
        mutationKey: ['auth', 'logout'],
        mutationFn: async () => {
            const res = await authAxiosInstance.post('/sign-out', {})
            return res.data;
        },
        onSuccess: async () => {
            qc.setQueryData(['auth', 'me'], null);
            await qc.invalidateQueries({ queryKey: ['auth', 'me'] })
        },
        onError: (error: AxiosError<POSKasirInternalCommonErrorResponse>) => {
            const msg = error.response?.data?.error || "Unknown error";
            toast.error(i18n.t('auth.logout_failed', { message: msg }));
        }
    })
}


// --- MUTATION: Update Avatar (Better Auth /update-user) ---
export const useUpdateAvatarMutation = () => {
    const qc = useQueryClient()

    return useMutation<
        InternalUserProfileResponse,
        AxiosError<POSKasirInternalCommonErrorResponse>,
        File
    >({
        mutationKey: ['auth', 'update-avatar'],
        mutationFn: async (file) => {
            const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(file);
            });
            const res = await authAxiosInstance.post('/update-user', { image: dataUrl });
            return mapBetterAuthUser(res.data?.user ?? res.data);
        },
        onSuccess: (newData) => {
            qc.setQueryData(['auth', 'me'], newData);
            return qc.invalidateQueries({ queryKey: ['auth', 'me'] })
        },
        onError: (error: AxiosError<POSKasirInternalCommonErrorResponse>) => {
            const msg = error.response?.data?.error || "Unknown error";
            toast.error(i18n.t('auth.update_avatar_failed', { message: msg }));
        }
    })
}


// --- MUTATION: Update Password (/api/auth/change-password) ---
export const useUpdatePasswordMutation = () => {
    return useMutation<
        any,
        AxiosError<POSKasirInternalCommonErrorResponse>,
        InternalUserUpdatePasswordRequest
    >({
        mutationKey: ['auth', 'update-password'],
        mutationFn: async (payload) => {
            const res = await authAxiosInstance.post('/change-password', {
                currentPassword: (payload as any).currentPassword ?? (payload as any).old_password ?? (payload as any).oldPassword,
                newPassword: (payload as any).newPassword ?? (payload as any).new_password,
            })
            return res.data;
        },
        onSuccess: async () => {
            toast.success(i18n.t('auth.update_password_success'))
        },
        onError: (error: AxiosError<POSKasirInternalCommonErrorResponse>) => {
            const msg = error.response?.data?.error || "Unknown error";
            toast.error(i18n.t('auth.update_password_failed', { message: msg }));
        }
    })
}