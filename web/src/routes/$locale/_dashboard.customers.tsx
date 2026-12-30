import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Layers, Users, Wallet } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CustomerGroupsTabContent } from "@/components/customer-groups/CustomerGroupsTabContent";
import { CustomerActions } from "@/components/customers/CustomerActions";
import { CustomerFormDialog } from "@/components/customers/CustomerFormDialog";
import { CustomersFilters } from "@/components/customers/CustomersFilters";
import { CustomersHeader } from "@/components/customers/CustomersHeader";
import { CustomersTable } from "@/components/customers/CustomersTable";
import { ListArea, prefetchList } from "@/components/ListArea";
import { NewPagination } from "@/components/pagination.tsx";
import { ReceivablesTabContent } from "@/components/receivables/ReceivablesTabContent";
import { FloatingActionButton } from "@/components/ui/fab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCreateCustomerGroupMutation } from "@/lib/api/query/customerGroups";
import type { Customer } from "@/lib/api/query/customers";
import {
	type CustomersListParams,
	customersListQueryOptions,
	useCreateCustomerMutation,
	useDeleteCustomerMutation,
	useUpdateCustomerMutation,
} from "@/lib/api/query/customers";
import { guardRoute } from "@/lib/auth/route-guard";
import { numSearch, optEnumSearch, strSearch } from "@/lib/searchParams";

const TABS = ["customers", "receivables", "groups"] as const;

export const Route = createFileRoute("/$locale/_dashboard/customers")({
	beforeLoad: guardRoute("/$locale/customers"),
	validateSearch: (search) => ({
		page: numSearch(search.page, 1),
		limit: numSearch(search.limit, 10),
		search: strSearch(search.search),
		tab: optEnumSearch(search.tab, TABS),
	}),

	loaderDeps: ({ search }) => ({
		page: search.page,
		limit: search.limit,
		search: search.search,
	}),

	loader: ({ context: { queryClient }, deps, cause }) => {
		const typedDeps = deps as CustomersListParams;
		return prefetchList(
			queryClient.ensureQueryData(
				customersListQueryOptions({
					page: typedDeps.page,
					limit: typedDeps.limit,
					search: typedDeps.search,
				}),
			),
			cause,
		);
	},

	component: CustomersPage,
});

function CustomersPage() {
	const { t } = useTranslation();
	const navigate = useNavigate({ from: Route.fullPath });
	const searchParams = Route.useSearch();

	const customersQuery = useQuery(
		customersListQueryOptions({
			page: searchParams.page,
			limit: searchParams.limit,
			search: searchParams.search,
		}),
	);

	const customers = customersQuery.data?.customers || [];
	const pagination = customersQuery.data?.pagination;

	const { isAllowed: canCreate } = useCreateCustomerMutation();
	const { isAllowed: canCreateGroup } = useCreateCustomerGroupMutation();
	const { isAllowed: canEdit } = useUpdateCustomerMutation();
	const { isAllowed: canDelete } = useDeleteCustomerMutation();

	const activeTab = searchParams.tab ?? "customers";
	const [isDialogOpen, setIsDialogOpen] = useState(false);
	const [groupDialogOpen, setGroupDialogOpen] = useState(false);
	const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
		null,
	);

	const handleSearch = (term: string) => {
		navigate({
			search: (prev) => ({ ...prev, search: term || undefined, page: 1 }),
			replace: true,
		});
	};

	const handlePageChange = (newPage: number) => {
		navigate({ search: (prev) => ({ ...prev, page: newPage }) });
	};

	const openCreateModal = () => {
		setSelectedCustomer(null);
		setIsDialogOpen(true);
	};

	const openEditModal = (customer: Customer) => {
		setSelectedCustomer(customer);
		setIsDialogOpen(true);
	};

	const isGroupsTab = activeTab === "groups";
	const isCustomersTab = activeTab === "customers";
	const canCreateCurrent = isCustomersTab
		? canCreate
		: isGroupsTab
			? canCreateGroup
			: false;
	const actionLabel = isGroupsTab
		? t("customer_groups.add_button")
		: t("customers.add_button", "Add Customer");
	const handleCreateClick = () => {
		if (isGroupsTab) {
			setGroupDialogOpen(true);
		} else {
			openCreateModal();
		}
	};

	return (
		<div className="flex flex-col gap-6 pb-20 md:pb-0">
			<CustomersHeader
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
							tab:
								val === "customers"
									? undefined
									: (val as (typeof TABS)[number]),
						}),
						replace: true,
					})
				}
				className="w-full"
			>
				<TabsList className="w-full md:w-fit">
					<TabsTrigger value="customers">
						<Users />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("customers.title")}
						</span>
					</TabsTrigger>
					<TabsTrigger value="receivables">
						<Wallet />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("receivables.title")}
						</span>
					</TabsTrigger>
					<TabsTrigger value="groups">
						<Layers />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("customer_groups.title")}
						</span>
					</TabsTrigger>
				</TabsList>

				<TabsContent value="customers" className="flex flex-col gap-6 pt-4">
					<CustomersFilters
						t={t}
						search={searchParams.search}
						onSearch={handleSearch}
					/>

					<ListArea query={customersQuery}>
						<CustomersTable
							customers={customers}
							t={t}
							renderActions={(customer) =>
								canEdit || canDelete ? (
									<CustomerActions
										customer={customer}
										onEdit={() => openEditModal(customer)}
										canEdit={canEdit}
										canDelete={canDelete}
									/>
								) : null
							}
						/>

						{pagination && (
							<NewPagination
								pagination={pagination}
								onClickPrev={() =>
									handlePageChange((pagination.current_page || 1) - 1)
								}
								onClickNext={() =>
									handlePageChange((pagination.current_page || 1) + 1)
								}
							/>
						)}
					</ListArea>
				</TabsContent>

				<TabsContent value="receivables" className="pt-4">
					<ReceivablesTabContent />
				</TabsContent>

				<TabsContent value="groups" className="pt-4">
					<CustomerGroupsTabContent
						createOpen={groupDialogOpen}
						onCreateOpenChange={setGroupDialogOpen}
					/>
				</TabsContent>
			</Tabs>

			{canCreateCurrent && (
				<FloatingActionButton label={actionLabel} onClick={handleCreateClick} />
			)}

			<CustomerFormDialog
				open={isDialogOpen}
				onOpenChange={setIsDialogOpen}
				customerToEdit={selectedCustomer}
			/>
		</div>
	);
}
