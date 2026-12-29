import { Search, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useDebounce } from "@/hooks/use-debounce";
import {
	ACTIVITY_ACTIONS,
	ACTIVITY_ENTITIES,
	type ActivityLogsSearch,
	useActivityLogUsers,
} from "@/lib/api/query/activity-logs";

interface ActivityLogsFiltersProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	search: ActivityLogsSearch;
	onSearch: (term: string) => void;
	updateFilter: (key: string, value: string | undefined) => void;
	onDateChange: (range: { from: string; to: string }) => void;
	onClear: () => void;
}

export function ActivityLogsFilters({
	t,
	search,
	onSearch,
	updateFilter,
	onDateChange,
	onClear,
}: ActivityLogsFiltersProps) {
	const [userQuery, setUserQuery] = useState("");
	const debounced = useDebounce(userQuery, 250);
	const users = useActivityLogUsers(debounced);
	// page and limit alone are not filters.
	const dirty = !!(
		search.search ||
		search.action_type ||
		search.entity_type ||
		search.user_id ||
		search.start_date ||
		search.end_date
	);
	return (
		<div className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-2 xl:grid-cols-4">
			<div className="relative sm:col-span-2">
				<Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
				<Input
					placeholder={t("activity_logs.search_placeholder", "Search logs...")}
					className="pl-8"
					value={search.search || ""}
					onChange={(e) => onSearch(e.target.value)}
				/>
			</div>

			<div>
				<Select
					value={search.action_type || "all"}
					onValueChange={(val) =>
						updateFilter("action_type", val === "all" ? undefined : val)
					}
				>
					<SelectTrigger className="w-full">
						<SelectValue
							placeholder={t(
								"activity_logs.filters.action_type",
								"Action Type",
							)}
						/>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							{t("activity_logs.filters.all_actions", "All Actions")}
						</SelectItem>
						{ACTIVITY_ACTIONS.map((action) => (
							<SelectItem key={action} value={action}>
								{t(
									`activity_logs.actions.${action}`,
									action.replace(/_/g, " "),
								)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			<div>
				<Select
					value={search.entity_type || "all"}
					onValueChange={(val) =>
						updateFilter("entity_type", val === "all" ? undefined : val)
					}
				>
					<SelectTrigger className="w-full">
						<SelectValue
							placeholder={t(
								"activity_logs.filters.entity_type",
								"Entity Type",
							)}
						/>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							{t("activity_logs.filters.all_entities", "All Entities")}
						</SelectItem>
						{ACTIVITY_ENTITIES.map((entity) => (
							<SelectItem key={entity} value={entity}>
								{t(`activity_logs.entities.${entity}`, entity)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			<Combobox
				value={search.user_id}
				onChange={(v) => updateFilter("user_id", v)}
				options={(users.data ?? []).map((u) => ({
					value: u.id,
					label: u.name,
					description: u.email,
				}))}
				onSearch={setUserQuery}
				allLabel={t("activity_logs.filters.all_users", "All Users")}
				searchPlaceholder={t(
					"activity_logs.filters.user_search",
					"Search name or email...",
				)}
				emptyText={t("activity_logs.filters.no_users", "No users found.")}
				aria-label={t("activity_logs.filters.user_label", "Filter by user")}
			/>

			<DateRangePicker
				date={{ from: search.start_date || "", to: search.end_date || "" }}
				onDateChange={onDateChange}
				className="[&_button]:w-full"
			/>

			{dirty && (
				<Button variant="outline" onClick={onClear} className="rounded-sharp">
					<X className="mr-2 h-4 w-4" />
					{t("common.clear_filters")}
				</Button>
			)}
		</div>
	);
}
