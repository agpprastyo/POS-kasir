import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Percent, Ticket } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { NewPagination } from "@/components/pagination";
import { PromotionFormDialog } from "@/components/promotions/PromotionFormDialog";
import { PromotionsActionDialogs } from "@/components/promotions/PromotionsActionDialogs";
import { PromotionsHeader } from "@/components/promotions/PromotionsHeader";
import { PromotionsTable } from "@/components/promotions/PromotionsTable";
import { FloatingActionButton } from "@/components/ui/fab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VouchersTabContent } from "@/components/vouchers/VouchersTabContent";
import {
	type Promotion,
	promotionsListQueryOptions,
	useCreatePromotionMutation,
	useDeletePromotionMutation,
	useUpdatePromotionMutation,
} from "@/lib/api/query/promotions";
import { useCreateVoucherMutation } from "@/lib/api/query/vouchers";
import { guardRoute } from "@/lib/auth/route-guard";
import { numSearch, optEnumSearch } from "@/lib/searchParams";

const TABS = ["promotions", "vouchers"] as const;

export const Route = createFileRoute("/$locale/_dashboard/promotions")({
	beforeLoad: guardRoute("/$locale/promotions"),
	validateSearch: (search) => ({
		page: numSearch(search.page, 1),
		limit: numSearch(search.limit, 10, 1),
		tab: optEnumSearch(search.tab, TABS),
	}),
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
	const createVoucherMutation = useCreateVoucherMutation();

	const activeTab = searchParams.tab ?? "promotions";
	const [isDialogOpen, setIsDialogOpen] = useState(false);
	const [voucherDialogOpen, setVoucherDialogOpen] = useState(false);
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

	const isVouchersTab = activeTab === "vouchers";
	const canCreateCurrent = isVouchersTab
		? createVoucherMutation.isAllowed
		: createMutation.isAllowed;
	const actionLabel = isVouchersTab
		? t("vouchers.add_button")
		: t("promotions.add_button");
	const handleCreateClick = () => {
		if (isVouchersTab) {
			setVoucherDialogOpen(true);
		} else {
			setEditing(null);
			setIsDialogOpen(true);
		}
	};

	return (
		<div className="flex flex-col gap-6 pb-20 md:pb-0">
			<PromotionsHeader
				t={t}
				onCreateClick={handleCreateClick}
				canCreate={canCreateCurrent}
				actionLabel={actionLabel}
			/>

			<Tabs
				value={activeTab}
				onValueChange={(val) =>
					navigate({
						search: (prev) => ({
							...prev,
							tab: val === "vouchers" ? "vouchers" : undefined,
						}),
						replace: true,
					})
				}
				className="w-full"
			>
				<TabsList className="w-full md:w-fit">
					<TabsTrigger value="promotions">
						<Percent />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("promotions.title")}
						</span>
					</TabsTrigger>
					<TabsTrigger value="vouchers">
						<Ticket />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("vouchers.title")}
						</span>
					</TabsTrigger>
				</TabsList>

				<TabsContent value="promotions" className="flex flex-col gap-6 pt-4">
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
				</TabsContent>

				<TabsContent value="vouchers" className="pt-4">
					<VouchersTabContent
						createOpen={voucherDialogOpen}
						onCreateOpenChange={setVoucherDialogOpen}
					/>
				</TabsContent>
			</Tabs>

			{canCreateCurrent && (
				<FloatingActionButton label={actionLabel} onClick={handleCreateClick} />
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
