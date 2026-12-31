import type { ErrorEnvelope } from "@lokakas/shared";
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

export interface VoucherRow {
	id: string;
	code: string;
	description: string | null;
	discountType: "percentage" | "fixed";
	discountValue: number;
	maxDiscountAmount: number | null;
	minOrderAmount: number;
	usageLimit: number | null;
	usedCount: number;
	perCustomerLimit: number | null;
	targetProductIds?: string | null;
	targetCategoryIds?: string | null;
	targetCustomerIds?: string | null;
	targetCustomerGroupIds?: string | null;
	startDate: string | null;
	endDate: string | null;
	isActive: boolean;
	createdAt: string;
	updatedAt: string;
}

export interface CreateVoucherInput {
	code: string;
	description?: string;
	discountType: "percentage" | "fixed";
	discountValue: number;
	maxDiscountAmount?: number;
	minOrderAmount?: number;
	usageLimit?: number;
	perCustomerLimit?: number;
	targetProductIds?: string;
	targetCategoryIds?: string;
	targetCustomerIds?: string;
	targetCustomerGroupIds?: string;
	startDate?: string;
	endDate?: string;
	isActive?: boolean;
}

export interface ValidateVoucherResult {
	voucherId: string;
	code: string;
	discountType: "percentage" | "fixed";
	discountValue: number;
	discountAmount: number;
	finalAmount: number;
}

export const vouchersListQueryOptions = () =>
	queryOptions<VoucherRow[], HttpError<ErrorEnvelope>>({
		queryKey: ["vouchers", "list"],
		queryFn: async () => unwrap(await http.get("/vouchers")),
	});

export const useVouchersQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/vouchers");
	const query = useQuery({ ...vouchersListQueryOptions(), enabled: isAllowed });
	return { ...query, isAllowed };
};

export const useCreateVoucherMutation = () => {
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/vouchers");
	const mutation = useMutation<unknown, HttpError, CreateVoucherInput>({
		mutationKey: ["vouchers", "create"],
		mutationFn: async (body) => unwrap(await http.post("/vouchers", body)),
		onSuccess: async () => {
			await qc.invalidateQueries({ queryKey: ["vouchers"] });
			toast.success(i18n.t("vouchers.messages.create_success"));
		},
		onError: (error) =>
			toast.error(apiErrorMessage(error) ?? i18n.t("vouchers.messages.failed")),
	});
	return { ...mutation, isAllowed };
};

export const useValidateVoucherMutation = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("POST", "/vouchers/validate");
	const mutation = useMutation<
		ValidateVoucherResult,
		HttpError,
		{ code: string; orderAmount: number }
	>({
		mutationKey: ["vouchers", "validate"],
		mutationFn: async (body) =>
			unwrap(await http.post("/vouchers/validate", body)),
		onError: (error) =>
			toast.error(
				apiErrorMessage(error) ?? i18n.t("vouchers.messages.validate_failed"),
			),
	});
	return { ...mutation, isAllowed };
};
