import type {
	BrandingSettings,
	Envelope,
	LogoUpload,
	PrinterSettings,
} from "@pos-kasir/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { axiosInstance, printerApi } from "@/lib/api/client";
import { useRBAC } from "@/lib/auth/rbac";

export const brandingSettingsQueryKey = ["branding-settings"];
export const printerSettingsQueryKey = ["printer-settings"];

export function useBrandingSettingsQuery() {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/settings/branding");
	const query = useQuery({
		queryKey: brandingSettingsQueryKey,
		queryFn: async () => {
			const res =
				await axiosInstance.get<Envelope<BrandingSettings>>(
					"/settings/branding",
				);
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
			const res = await axiosInstance.put<Envelope<BrandingSettings>>(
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
			const res = await axiosInstance.post<Envelope<LogoUpload>>(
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
				await axiosInstance.get<Envelope<PrinterSettings>>("/settings/printer");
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
			const res = await axiosInstance.put<Envelope<PrinterSettings>>(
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
