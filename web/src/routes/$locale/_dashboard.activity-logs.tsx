import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ActivityLogsFilters } from "@/components/activity-logs/ActivityLogsFilters";
import { ActivityLogsHeader } from "@/components/activity-logs/ActivityLogsHeader";
import { ActivityLogsTable } from "@/components/activity-logs/ActivityLogsTable";
import { ListArea, prefetchList } from "@/components/ListArea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	type ActivityLogsSearch,
	activityLogsListQueryOptions,
} from "@/lib/api/query/activity-logs";
import { guardRoute } from "@/lib/auth/route-guard";
import { numSearch, optEnumSearch, strSearch } from "@/lib/searchParams";

// ponytail: mirrors shared activityAction/activityEntity enums; validateSearch
// stays zod-free so the enums don't pull zod into the initial chunk.
const ACTIONS = [
	"CREATE",
	"UPDATE",
	"DELETE",
	"CANCEL",
	"PROCESS_PAYMENT",
	"LOGIN_SUCCESS",
	"LOGIN_FAILED",
] as const;
const ENTITIES = [
	"PRODUCT",
	"CATEGORY",
	"CANCELLATION_REASON",
	"PROMOTION",
	"ORDER",
	"USER",
	"CUSTOMER",
	"SETTINGS",
	"SHIFT",
] as const;

export const Route = createFileRoute("/$locale/_dashboard/activity-logs")({
	validateSearch: (search): ActivityLogsSearch => {
		const entity =
			typeof search.entity_type === "string"
				? search.entity_type.toUpperCase()
				: search.entity_type;
		const rawAction =
			typeof search.action_type === "string"
				? search.action_type.toUpperCase()
				: search.action_type;
		const action =
			rawAction === "LOGIN"
				? "LOGIN_SUCCESS"
				: rawAction === "LOGOUT"
					? undefined
					: rawAction;
		return {
			page: numSearch(search.page, 1, 1),
			limit: numSearch(search.limit, 10, 1, 100),
			search: strSearch(search.search),
			start_date: strSearch(search.start_date),
			end_date: strSearch(search.end_date),
			user_id: strSearch(search.user_id),
			entity_type: optEnumSearch(entity, ENTITIES),
			action_type: optEnumSearch(action, ACTIONS),
		};
	},
	loaderDeps: ({ search }) => search,
	loader: ({ context: { queryClient }, deps, cause }) =>
		prefetchList(
			queryClient.ensureQueryData(activityLogsListQueryOptions(deps)),
			cause,
		),
	beforeLoad: guardRoute("/$locale/activity-logs"),
	component: ActivityLogsPage,
});

function ActivityLogsPage() {
	const { t } = useTranslation();
	const search: ActivityLogsSearch = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const query = useQuery(activityLogsListQueryOptions(search));
	const data = query.data;

	const handleSearch = (term: string) => {
		navigate({
			search: (prev) => ({ ...prev, search: term, page: 1 }),
		});
	};

	const handlePageChange = (newPage: number) => {
		navigate({
			search: (prev) => ({ ...prev, page: newPage }),
		});
	};

	const updateFilter = (key: string, value: string | undefined) => {
		navigate({
			search: (prev) => ({ ...prev, [key]: value, page: 1 }),
		});
	};

	return (
		<div className="space-y-6">
			<ActivityLogsHeader
				t={t}
				onClearFilters={() => navigate({ search: { page: 1, limit: 10 } })}
			/>

			<Card className="border-0 shadow-sm">
				<CardHeader>
					<CardTitle>{t("activity_logs.list_title")}</CardTitle>
					<ActivityLogsFilters
						t={t}
						search={search}
						onSearch={handleSearch}
						updateFilter={updateFilter}
						onDateChange={({ from, to }) => {
							navigate({
								search: (prev) => ({
									...prev,
									start_date: from || undefined,
									end_date: to || undefined,
									page: 1,
								}),
							});
						}}
					/>
				</CardHeader>
				<CardContent>
					<ListArea query={query}>
						<ActivityLogsTable
							t={t}
							logs={data?.logs}
							page={search.page}
							totalPages={data?.totalPages || 1}
							onPageChange={handlePageChange}
						/>
					</ListArea>
				</CardContent>
			</Card>
		</div>
	);
}
