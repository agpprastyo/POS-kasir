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
	activityLogsSearchSchema,
} from "@/lib/api/query/activity-logs";
import { guardRoute } from "@/lib/auth/route-guard";

export const Route = createFileRoute("/$locale/_dashboard/activity-logs")({
	validateSearch: activityLogsSearchSchema,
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
