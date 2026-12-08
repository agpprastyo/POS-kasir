import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { NewPagination } from "@/components/pagination";
import { PromotionFormDialog } from "@/components/promotions/PromotionFormDialog";
import { PromotionsActionDialogs } from "@/components/promotions/PromotionsActionDialogs";
import { PromotionsHeader } from "@/components/promotions/PromotionsHeader";
import { PromotionsTable } from "@/components/promotions/PromotionsTable";
import {
	type Promotion,
	promotionsListQueryOptions,
	useCreatePromotionMutation,
	useDeletePromotionMutation,
	useUpdatePromotionMutation,
} from "@/lib/api/query/promotions";
import { guardRoute } from "@/lib/auth/route-guard";

const promotionsSearchSchema = z.object({
	page: z.number().catch(1),
	limit: z.number().min(1).catch(10),
});

export const Route = createFileRoute("/$locale/_dashboard/promotions")({
	beforeLoad: guardRoute("/$locale/promotions"),
	validateSearch: (search) => promotionsSearchSchema.parse(search),
	loaderDeps: ({ search }) => ({
		page: search.page,
		limit: search.limit,
	}),
	loader: ({ context: { queryClient }, deps }) => {
		return queryClient.ensureQueryData(
			promotionsListQueryOptions({
				limit: deps.limit,
				page: deps.page,
			}),
		);
	},
	component: PromotionsPage,
});

function PromotionsPage() {
	const { t } = useTranslation();
	const navigate = useNavigate({ from: Route.fullPath });
	const searchParams = Route.useSearch();

	const promotionsQuery = useQuery(
		promotionsListQueryOptions({
			limit: searchParams.limit,
			page: searchParams.page,
		}),
	);

	const promotions = promotionsQuery.data?.promotions || [];
	const pagination = promotionsQuery.data?.pagination || {};

	const deleteMutation = useDeletePromotionMutation();
	const updateMutation = useUpdatePromotionMutation();
	const createMutation = useCreatePromotionMutation();

	const [isDialogOpen, setIsDialogOpen] = useState(false);
	const [editing, setEditing] = useState<Promotion | null>(null);
	const [deleteId, setDeleteId] = useState<string | null>(null);

	const togglingRef = useRef(false);

	const closeForm = (open: boolean) => {
		setIsDialogOpen(open);
		if (!open) setEditing(null);
	};

	const handleToggleActive = (promo: Promotion, isActive: boolean) => {
		// isPending lags one tick behind a fast double click: guard with a ref too
		if (togglingRef.current) return;
		togglingRef.current = true;
		updateMutation.mutate(
			{ id: promo.id, body: { isActive } },
			{ onSettled: () => (togglingRef.current = false) },
		);
	};

	const handlePageChange = (newPage: number) => {
		navigate({ search: (prev) => ({ ...prev, page: newPage }) });
	};

	const handleDelete = (id: string) => {
		setDeleteId(id);
	};

	const confirmDelete = () => {
		if (deleteId) {
			deleteMutation.mutate(deleteId, {
				onSuccess: () => setDeleteId(null),
			});
		}
	};

	return (
		<div className="flex flex-col gap-6">
			<PromotionsHeader
				t={t}
				onCreateClick={() => {
					setEditing(null);
					setIsDialogOpen(true);
				}}
				canCreate={createMutation.isAllowed}
			/>

			<PromotionsTable
				promotions={promotions}
				t={t}
				onDelete={handleDelete}
				onEdit={(promo) => {
					setEditing(promo);
					setIsDialogOpen(true);
				}}
				onToggleActive={handleToggleActive}
				togglePending={updateMutation.isPending}
				canEdit={updateMutation.isAllowed}
				canDelete={deleteMutation.isAllowed}
			/>

			{promotions.length > 0 && pagination && (
				<NewPagination
					pagination={pagination}
					onClickPrev={() =>
						// biome-ignore lint/suspicious/noExplicitAny: legacy any
						handlePageChange(((pagination as any).current_page || 1) - 1)
					}
					onClickNext={() =>
						// biome-ignore lint/suspicious/noExplicitAny: legacy any
						handlePageChange(((pagination as any).current_page || 1) + 1)
					}
				/>
			)}

			<PromotionFormDialog
				open={isDialogOpen}
				onOpenChange={closeForm}
				promotion={editing}
			/>

			<PromotionsActionDialogs
				deleteId={deleteId}
				setDeleteId={setDeleteId}
				confirmDelete={confirmDelete}
				isDeleting={deleteMutation.isPending}
				t={t}
			/>
		</div>
	);
}
