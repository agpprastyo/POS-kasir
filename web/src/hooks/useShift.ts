import type {
	CashTransaction,
	CashTransactionCreate,
	Envelope,
	Shift,
	ShiftEnd,
	ShiftStart,
} from "@pos-kasir/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { axiosInstance } from "@/lib/api/client";
import { toast } from "@/lib/toast";

export const useGetCurrentShift = (options?: { enabled?: boolean }) => {
	return useQuery({
		queryKey: ["shift", "current"],
		queryFn: async () => {
			const { withCatalogCache } = await import("@/offline/catalog-cache");
			// Offline reload shows the last known shift (display only, #498); the server stays the truth.
			return withCatalogCache("shift-current", async () => {
				try {
					const { data } =
						await axiosInstance.get<Envelope<Shift | null>>("/shifts/current");
					return data.data;
					// biome-ignore lint/suspicious/noExplicitAny: legacy any
				} catch (error: any) {
					if (error.response?.status === 404) {
						return null;
					}
					throw error;
				}
			});
		},
		retry: false,
		enabled: options?.enabled,
	});
};

export const useStartShift = () => {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (req: ShiftStart) => {
			const { data } = await axiosInstance.post<Envelope<Shift>>(
				"/shifts/start",
				req,
			);
			return data.data;
		},
		onSuccess: (data) => {
			toast.success(t("shift.messages.start_success"));
			queryClient.setQueryData(["shift", "current"], data);
		},
	});
};

export const useEndShift = () => {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (req: ShiftEnd) => {
			const { data } = await axiosInstance.post<Envelope<Shift>>(
				"/shifts/end",
				req,
			);
			return data.data;
		},
		onSuccess: () => {
			toast.success(t("shift.messages.end_success"));
			queryClient.setQueryData(["shift", "current"], null);
			queryClient.invalidateQueries({ queryKey: ["shift"] });
		},
	});
};

export const useCreateCashTransaction = () => {
	const { t } = useTranslation();
	return useMutation({
		mutationFn: async (req: CashTransactionCreate) => {
			const { data } = await axiosInstance.post<Envelope<CashTransaction>>(
				"/shifts/cash-transaction",
				req,
			);
			return data.data;
		},
		onSuccess: () => {
			toast.success(t("shift.messages.transaction_recorded"));
		},
	});
};
