import type { Shift, ShiftEnd, ShiftStart } from "@pos-kasir/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { axiosInstance } from "@/lib/api/client";
import type {
	InternalShiftCashTransactionRequest,
	InternalShiftCashTransactionResponse,
} from "@/lib/api/generated";

export const useGetCurrentShift = (options?: { enabled?: boolean }) => {
	return useQuery({
		queryKey: ["shift", "current"],
		queryFn: async () => {
			try {
				const { data } = await axiosInstance.get<{
					data: Shift;
				}>("/shifts/current");
				return data.data;
				// biome-ignore lint/suspicious/noExplicitAny: legacy any
			} catch (error: any) {
				if (error.response?.status === 404) {
					return null;
				}
				throw error;
			}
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
			const { data } = await axiosInstance.post<{
				data: Shift;
			}>("/shifts/start", req);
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
			const { data } = await axiosInstance.post<{
				data: Shift;
			}>("/shifts/end", req);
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
		mutationFn: async (req: InternalShiftCashTransactionRequest) => {
			const { data } = await axiosInstance.post<{
				data: InternalShiftCashTransactionResponse;
			}>("/shifts/cash-transaction", req);
			return data.data;
		},
		onSuccess: () => {
			toast.success(t("shift.messages.transaction_recorded"));
		},
	});
};
