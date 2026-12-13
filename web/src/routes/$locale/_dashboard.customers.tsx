import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { CustomerActions } from "@/components/customers/CustomerActions";
import { CustomerFormDialog } from "@/components/customers/CustomerFormDialog";
import { CustomersFilters } from "@/components/customers/CustomersFilters";
import { CustomersHeader } from "@/components/customers/CustomersHeader";
import { CustomersTable } from "@/components/customers/CustomersTable";
import { ListArea, prefetchList } from "@/components/ListArea";
import { NewPagination } from "@/components/pagination.tsx";
import type { Customer } from "@/lib/api/query/customers";
import {
	type CustomersListParams,
	customersListQueryOptions,
	useCreateCustomerMutation,
	useDeleteCustomerMutation,
	useUpdateCustomerMutation,
} from "@/lib/api/query/customers";
import { guardRoute } from "@/lib/auth/route-guard";

const customersSearchSchema = z.object({
	page: z.number().catch(1),
	limit: z.number().catch(10),
	search: z.string().optional(),
});

export const Route = createFileRoute("/$locale/_dashboard/customers")({
	beforeLoad: guardRoute("/$locale/customers"),
	validateSearch: (search) => customersSearchSchema.parse(search),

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
	const searchParams = Route.useSearch() as CustomersListParams;

	const customersQuery = useQuery(customersListQueryOptions(searchParams));

	const customers = customersQuery.data?.customers || [];
	const pagination = customersQuery.data?.pagination;

	const { isAllowed: canCreate } = useCreateCustomerMutation();
	const { isAllowed: canEdit } = useUpdateCustomerMutation();
	const { isAllowed: canDelete } = useDeleteCustomerMutation();

	const [isDialogOpen, setIsDialogOpen] = useState(false);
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

	return (
		<div className="flex flex-col gap-6">
			<CustomersHeader
				t={t}
				onCreateClick={openCreateModal}
				canCreate={canCreate}
			/>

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

			<CustomerFormDialog
				open={isDialogOpen}
				onOpenChange={setIsDialogOpen}
				customerToEdit={selectedCustomer}
			/>
		</div>
	);
}
