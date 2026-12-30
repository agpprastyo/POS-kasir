import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ShieldCheck, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ListArea, prefetchList } from "@/components/ListArea";
import { NewPagination } from "@/components/pagination.tsx";
import { RolesTabContent } from "@/components/roles/RolesTabContent";
import { FloatingActionButton } from "@/components/ui/fab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

const STATUSES = ["active", "deleted", "all"] as const;
const TABS = ["users", "roles"] as const;

const guardUsers = guardRoute("/$locale/users");
const guardRoles = guardRoute("/$locale/roles");

// --- ROUTE DEFINITION ---
export const Route = createFileRoute("/$locale/_dashboard/users")({
	beforeLoad: (args: {
		context: Parameters<typeof guardUsers>[0]["context"];
		params: { locale: string };
		search?: { tab?: "users" | "roles" };
	}) => {
		if (args.search?.tab === "roles") {
			return guardRoles(args);
		}
		return guardUsers(args);
	},
	validateSearch: (search) => ({
		page: numSearch(search.page, 1),
		limit: numSearch(search.limit, 10),
		search: strSearch(search.search),
		role: strSearch(search.role),
		status: optEnumSearch(search.status, STATUSES),
		tab: optEnumSearch(search.tab, TABS),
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
	const [roleDialogOpen, setRoleDialogOpen] = useState(false);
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
				role: role === "all" ? undefined : role,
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

	const activeTab = searchParams.tab ?? "users";
	const isRolesTab = activeTab === "roles";
	const canCreateCurrent = isRolesTab ? true : canCreate;
	const actionLabel = isRolesTab
		? t("roles.add_button")
		: t("users.add_button");
	const handleCreateClick = () => {
		if (isRolesTab) {
			setRoleDialogOpen(true);
		} else {
			openCreateModal();
		}
	};

	return (
		<div className="flex flex-col gap-6 pb-20 md:pb-0">
			<UsersHeader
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
							tab: val === "roles" ? "roles" : undefined,
						}),
						replace: true,
					})
				}
				className="space-y-4"
			>
				<TabsList className="w-full md:w-fit">
					<TabsTrigger value="users">
						<Users />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("users.title")}
						</span>
					</TabsTrigger>
					<TabsTrigger value="roles">
						<ShieldCheck />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("roles.title")}
						</span>
					</TabsTrigger>
				</TabsList>

				<TabsContent value="users" className="space-y-6">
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
				</TabsContent>

				<TabsContent value="roles">
					<RolesTabContent
						createOpen={roleDialogOpen}
						onCreateOpenChange={setRoleDialogOpen}
					/>
				</TabsContent>
			</Tabs>

			{canCreateCurrent && (
				<FloatingActionButton label={actionLabel} onClick={handleCreateClick} />
			)}

			<UserFormDialog
				open={isDialogOpen}
				onOpenChange={setIsDialogOpen}
				userToEdit={selectedUser}
			/>
		</div>
	);
}
