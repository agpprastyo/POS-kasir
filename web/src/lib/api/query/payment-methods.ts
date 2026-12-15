import type { ErrorEnvelope } from "@pos-kasir/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useRBAC } from "@/lib/auth/rbac";
import { paymentMethodsApi } from "../client";
import type { HttpError } from "../http";
import type { PaymentMethodResponse } from "../types";

export const paymentMethodsListQueryOptions = () =>
	queryOptions<PaymentMethodResponse[], HttpError<ErrorEnvelope>>({
		queryKey: ["payment-methods", "list"],
		queryFn: async () => {
			const { withCatalogCache } = await import("@/offline/catalog-cache");
			return withCatalogCache("payment-methods", async () => {
				const res = await paymentMethodsApi.paymentMethodsGet();
				// biome-ignore lint/suspicious/noExplicitAny: legacy any
				return (res.data as any).data;
			});
		},
	});

export const usePaymentMethodsListQuery = () => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/payment-methods");
	const query = useQuery({
		...paymentMethodsListQueryOptions(),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

export type PaymentKind = "cash" | "qris" | "manual";

/**
 * ponytail: `payment_methods` has only `id`, `name`, `is_active` (no type column),
 * so the kind comes from the exact names seeded in `api/scripts/seed.sql`
 * (`Tunai`, `QRIS`, `Transfer Bank`, `Debit / EDC`). A renamed or new method falls
 * back to manual confirmation for the order total. Read a `type` column here once
 * the API has one.
 */
const SEED_KINDS: Record<string, PaymentKind> = { tunai: "cash", qris: "qris" };

export const paymentKind = (name?: string | null): PaymentKind =>
	SEED_KINDS[name?.trim().toLowerCase() ?? ""] ?? "manual";
