import type {
	BrandingSettings,
	Envelope,
	GeneralSettings,
	LogoUpload,
	MidtransSettingsResponse,
	MidtransSettingsUpdate,
	NotificationSettingsResponse,
	NotificationSettingsUpdate,
	PrinterSettings,
	SmtpDnsCheckResponse,
	SmtpSettingsResponse,
	SmtpSettingsUpdate,
	SmtpTestEmailRequest,
	TaxSettings,
} from "@lokakas/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http, printerApi } from "@/lib/api/client";
import { useRBAC } from "@/lib/auth/rbac";

export const brandingSettingsQueryKey = ["branding-settings"];
export const printerSettingsQueryKey = ["printer-settings"];
export const generalSettingsQueryKey = ["general-settings"];
export const midtransSettingsQueryKey = ["midtrans-settings"];
export const smtpSettingsQueryKey = ["smtp-settings"];
export const notificationSettingsQueryKey = ["notification-settings"];
export const taxSettingsQueryKey = ["tax-settings"];

export function useBrandingSettingsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/branding");
	const query = useQuery({
		queryKey: brandingSettingsQueryKey,
		queryFn: async () => {
			const res =
				await http.get<Envelope<BrandingSettings>>("/settings/branding");
			return res.data.data;
		},
		staleTime: Infinity,
		gcTime: Infinity,
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
}

export function useUpdateBrandingSettingsMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/settings/branding");

	const mutation = useMutation({
		mutationFn: async (data: BrandingSettings) => {
			const res = await http.put<Envelope<BrandingSettings>>(
				"/settings/branding",
				data,
			);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: brandingSettingsQueryKey });
		},
	});

	return { ...mutation, isAllowed };
}

export function useUpdateLogoMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/settings/branding/logo");

	const mutation = useMutation({
		mutationFn: async (file: File) => {
			const form = new FormData();
			form.append("logo", file);
			const res = await http.post<Envelope<LogoUpload>>(
				"/settings/branding/logo",
				form,
			);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: brandingSettingsQueryKey });
		},
	});

	return { ...mutation, isAllowed };
}

export function usePrinterSettingsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/printer");
	const query = useQuery({
		queryKey: printerSettingsQueryKey,
		queryFn: async () => {
			const res =
				await http.get<Envelope<PrinterSettings>>("/settings/printer");
			return res.data.data;
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
}

export function useUpdatePrinterSettingsMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/settings/printer");

	const mutation = useMutation({
		mutationFn: async (data: PrinterSettings) => {
			const res = await http.put<Envelope<PrinterSettings>>(
				"/settings/printer",
				data,
			);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: printerSettingsQueryKey });
		},
	});

	return { ...mutation, isAllowed };
}

export function useTestPrintMutation() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/settings/printer/test");

	const mutation = useMutation({
		mutationFn: async () => {
			const res = await printerApi.settingsPrinterTestPost();
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data;
		},
	});

	return { ...mutation, isAllowed };
}

export function useDiscoverPrintersQuery(enabled: boolean = false) {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/printer/discover");
	const query = useQuery({
		queryKey: ["discovered-printers"],
		queryFn: async () => {
			const res = await printerApi.settingsPrinterDiscoverGet();
			// biome-ignore lint/suspicious/noExplicitAny: legacy any
			return (res.data as any).data as {
				ip: string;
				port: number;
				name: string;
			}[];
		},
		enabled: enabled && isAllowed,
		staleTime: 0,
	});
	return { ...query, isAllowed };
}

export function useGeneralSettingsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/general");
	const query = useQuery({
		queryKey: generalSettingsQueryKey,
		queryFn: async () => {
			const res =
				await http.get<Envelope<GeneralSettings>>("/settings/general");
			return res.data.data;
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
}

export function useUpdateGeneralSettingsMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/settings/general");

	const mutation = useMutation({
		mutationFn: async (data: GeneralSettings) => {
			const res = await http.put<Envelope<GeneralSettings>>(
				"/settings/general",
				data,
			);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: generalSettingsQueryKey });
		},
	});

	return { ...mutation, isAllowed };
}

export function useMidtransSettingsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/midtrans");
	const query = useQuery({
		queryKey: midtransSettingsQueryKey,
		queryFn: async () => {
			const res =
				await http.get<Envelope<MidtransSettingsResponse>>(
					"/settings/midtrans",
				);
			return res.data.data;
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
}

export function useUpdateMidtransSettingsMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/settings/midtrans");

	const mutation = useMutation({
		mutationFn: async (data: MidtransSettingsUpdate) => {
			const res = await http.put<Envelope<MidtransSettingsResponse>>(
				"/settings/midtrans",
				data,
			);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: midtransSettingsQueryKey });
		},
	});

	return { ...mutation, isAllowed };
}

export function useSmtpSettingsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/smtp");
	const query = useQuery({
		queryKey: smtpSettingsQueryKey,
		queryFn: async () => {
			const res =
				await http.get<Envelope<SmtpSettingsResponse>>("/settings/smtp");
			return res.data.data;
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
}

export function useUpdateSmtpSettingsMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/settings/smtp");

	const mutation = useMutation({
		mutationFn: async (data: SmtpSettingsUpdate) => {
			const res = await http.put<Envelope<SmtpSettingsResponse>>(
				"/settings/smtp",
				data,
			);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: smtpSettingsQueryKey });
		},
	});

	return { ...mutation, isAllowed };
}

export function useCheckSmtpDnsMutation() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/settings/smtp/check-dns");

	const mutation = useMutation({
		mutationFn: async () => {
			const res = await http.post<Envelope<SmtpDnsCheckResponse>>(
				"/settings/smtp/check-dns",
			);
			return res.data.data;
		},
	});

	return { ...mutation, isAllowed };
}

export function useSendSmtpTestEmailMutation() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/settings/smtp/test");

	const mutation = useMutation({
		mutationFn: async (data: SmtpTestEmailRequest) => {
			const res = await http.post<Envelope<{ sent: boolean }>>(
				"/settings/smtp/test",
				data,
			);
			return res.data.data;
		},
	});

	return { ...mutation, isAllowed };
}

export function useNotificationSettingsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/notifications");
	const query = useQuery({
		queryKey: notificationSettingsQueryKey,
		queryFn: async () => {
			const res = await http.get<Envelope<NotificationSettingsResponse>>(
				"/settings/notifications",
			);
			return res.data.data;
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
}

export function useUpdateNotificationSettingsMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/settings/notifications");
	const mutation = useMutation({
		mutationFn: async (data: NotificationSettingsUpdate) => {
			const res = await http.put<Envelope<NotificationSettingsResponse>>(
				"/settings/notifications",
				data,
			);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: notificationSettingsQueryKey });
		},
	});
	return { ...mutation, isAllowed };
}

export function useTestNotificationMutation() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/settings/notifications/test");
	const mutation = useMutation({
		mutationFn: async () => {
			const res = await http.post<
				Envelope<{
					results: Array<{ channel: string; ok: boolean; error?: string }>;
				}>
			>("/settings/notifications/test");
			return res.data.data;
		},
	});
	return { ...mutation, isAllowed };
}

export function useTaxSettingsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/tax");
	const query = useQuery({
		queryKey: taxSettingsQueryKey,
		queryFn: async () => {
			const res = await http.get<Envelope<TaxSettings>>("/settings/tax");
			return res.data.data;
		},
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
}

export function useUpdateTaxSettingsMutation() {
	const queryClient = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("PUT", "/settings/tax");
	const mutation = useMutation({
		mutationFn: async (data: TaxSettings) => {
			const res = await http.put<Envelope<TaxSettings>>("/settings/tax", data);
			return res.data.data;
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: taxSettingsQueryKey });
		},
	});
	return { ...mutation, isAllowed };
}
