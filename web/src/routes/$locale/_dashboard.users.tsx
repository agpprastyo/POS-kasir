import type { UserRole } from "@pos-kasir/shared";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ListArea, prefetchList } from "@/components/ListArea";
import { NewPagination } from "@/components/pagination.tsx";
import { UserActions } from "@/components/users/UserActions";
import { UserFormDialog } from "@/components/users/UserFormDialog";
import { UsersFilters } from "@/components/users/UsersFilters";
import { UsersHeader } from "@/components/users/UsersHeader";
import { UsersTable } from "@/components/users/UsersTable";
import {
	type User,
	useCreateUserMutation,
	useDeleteUserMutation,
	usersListQueryOptions,
	useToggleUserStatusMutation,
	useUpdateUserMutation,
} from "@/lib/api/query/user";
import { guardRoute } from "@/lib/auth/route-guard";
import { numSearch, optEnumSearch, strSearch } from "@/lib/searchParams";

const ROLES = [
	"admin",
	"manager",
	"cashier",
] as const satisfies readonly UserRole[];
const STATUSES = ["active", "deleted", "all"] as const;

// --- ROUTE DEFINITION ---
export const Route = createFileRoute("/$locale/_dashboard/users")({
	beforeLoad: guardRoute("/$locale/users"),
	validateSearch: (search) => ({
		page: numSearch(search.page, 1),
		limit: numSearch(search.limit, 10),
		search: strSearch(search.search),
		role: optEnumSearch(search.role, ROLES),
		status: optEnumSearch(search.status, STATUSES),
	}),

	loaderDeps: ({ search }) => ({
		page: search.page,
		limit: search.limit,
		search: search.search,
		role: search.role,
		status: search.status,
	}),

	loader: ({ context: { queryClient }, deps, cause }) => {
		return prefetchList(
			queryClient.ensureQueryData(
				usersListQueryOptions({
					page: deps.page,
					limit: deps.limit,
					search: deps.search,
					role: deps.role,
					status: deps.status,
				}),
			),
			cause,
		);
	},

	component: UsersPage,
});

// --- MAIN COMPONENT ---
function UsersPage() {
	const { t } = useTranslation();
	const navigate = useNavigate({ from: Route.fullPath });
	const searchParams = Route.useSearch();

	const usersQuery = useQuery(usersListQueryOptions(searchParams));

	const users = usersQuery.data?.users || [];
	const pagination = usersQuery.data?.pagination;

	const { isAllowed: canCreate } = useCreateUserMutation();
	const { isAllowed: canEdit } = useUpdateUserMutation();
	const { isAllowed: canDelete } = useDeleteUserMutation();
	const { isAllowed: canToggle } = useToggleUserStatusMutation();

	const [isDialogOpen, setIsDialogOpen] = useState(false);
	const [selectedUser, setSelectedUser] = useState<User | null>(null);

	// Handlers
	const handleSearch = (term: string) => {
		navigate({
			search: (prev) => ({ ...prev, search: term || undefined, page: 1 }),
			replace: true,
		});
	};

	const handleFilterRole = (role: string) => {
		navigate({
			search: (prev) => ({
				...prev,
				role: role === "all" ? undefined : (role as UserRole),
				page: 1,
			}),
		});
	};

	const handlePageChange = (newPage: number) => {
		navigate({ search: (prev) => ({ ...prev, page: newPage }) });
	};

	const openCreateModal = () => {
		setSelectedUser(null);
		setIsDialogOpen(true);
	};

	const openEditModal = (user: User) => {
		setSelectedUser(user);
		setIsDialogOpen(true);
	};

	return (
		<div className="flex flex-col gap-6">
			<UsersHeader
				t={t}
				onCreateClick={openCreateModal}
				canCreate={canCreate}
			/>

			<UsersFilters
				t={t}
				search={searchParams.search}
				onSearch={handleSearch}
				role={searchParams.role}
				onRoleChange={handleFilterRole}
			/>

			<ListArea query={usersQuery}>
				<UsersTable
					users={users}
					t={t}
					renderActions={(user) =>
						canEdit || canDelete || canToggle ? (
							<UserActions
								user={user}
								onEdit={() => openEditModal(user)}
								canEdit={canEdit}
								canDelete={canDelete}
								canToggle={canToggle}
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

			<UserFormDialog
				open={isDialogOpen}
				onOpenChange={setIsDialogOpen}
				userToEdit={selectedUser}
			/>
		</div>
	);
}
