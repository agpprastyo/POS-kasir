import type {
	ActivityAction,
	ActivityEntity,
	ActivityLog,
	ActivityLogsQuery,
	ActivityLogsResponse,
} from "@lokakas/shared";
import {
	keepPreviousData,
	queryOptions,
	useQuery,
} from "@tanstack/react-query";
import { useRBAC } from "@/lib/auth/rbac";
import { utc } from "../adapters";
import { http } from "../client";

// Local copies of the shared enum values: importing the zod schemas here would
// pull zod into the initial chunk (this module is loaded by a route loader).
export const ACTIVITY_ACTIONS: ActivityAction[] = [
	"CREATE",
	"UPDATE",
	"DELETE",
	"CANCEL",
	"DOWNLOAD",
	"PROCESS_PAYMENT",
	"LOGIN_SUCCESS",
	"LOGIN_FAILED",
];
export const ACTIVITY_ENTITIES: ActivityEntity[] = [
	"PRODUCT",
	"CATEGORY",
	"CANCELLATION_REASON",
	"PROMOTION",
	"ORDER",
	"USER",
	"CUSTOMER",
	"SETTINGS",
	"SHIFT",
	"ROLE",
	"BACKUP",
];

export type { ActivityAction, ActivityEntity };

/** Row as shown: `details` parsed, `createdAt` as UTC ISO. */
export type ActivityLogRow = Omit<ActivityLog, "details"> & {
	details: unknown;
};

export type ActivityLogsSearch = {
	page: number;
	limit: number;
	search?: string;
	start_date?: string;
	end_date?: string;
	user_id?: string;
	entity_type?: ActivityEntity;
	action_type?: ActivityAction;
};

/** `details` is stored as a JSON string; a failed parse is shown as stored. */
const parseDetails = (d: string | null): unknown => {
	if (d === null) return undefined;
	try {
		return JSON.parse(d);
	} catch {
		return d;
	}
};

/** Page search params -> `GET /activity-logs` query (server paging and filters). */
const toParams = (p: ActivityLogsSearch): ActivityLogsQuery => ({
	page: p.page,
	limit: p.limit,
	actionType: p.action_type || undefined,
	entityType: p.entity_type || undefined,
	userId: p.user_id || undefined,
	search: p.search || undefined,
	from: p.start_date || undefined,
	to: p.end_date || undefined,
});

export const activityLogsListQueryOptions = (search: ActivityLogsSearch) =>
	queryOptions({
		queryKey: ["activity-logs", search],
		retryOnMount: false,
		placeholderData: keepPreviousData,
		queryFn: async () => {
			const res = await http.get<ActivityLogsResponse>("/activity-logs", {
				params: toParams(search),
			});
			const { data, total, limit } = res.data;
			const logs = data.map((l: ActivityLog) => ({
				...l,
				details: parseDetails(l.details),
				createdAt: utc(l.createdAt),
			}));
			return { logs, totalPages: Math.max(1, Math.ceil(total / limit)) };
		},
	});

export const useActivityLogsList = (search: ActivityLogsSearch) => {
	const { canAccessApi } = useRBAC();
	const isAllowed = canAccessApi("GET", "/activity-logs");
	const query = useQuery({
		...activityLogsListQueryOptions(search),
		enabled: isAllowed,
	});
	return { ...query, isAllowed };
};

/** Row of `GET /activity-logs/users`: id, name, email only. */
export type ActivityLogUser = { id: string; name: string; email: string };

export const activityLogUsersQueryOptions = (q: string) =>
	queryOptions({
		queryKey: ["activity-logs", "users", q],
		placeholderData: keepPreviousData,
		staleTime: 30_000,
		queryFn: async () =>
			(
				await http.get<{ data: ActivityLogUser[] }>("/activity-logs/users", {
					params: { q: q || undefined, limit: 20 },
				})
			).data.data,
	});

export const useActivityLogUsers = (q: string) => {
	const { canAccessApi } = useRBAC();
	return useQuery({
		...activityLogUsersQueryOptions(q),
		enabled: canAccessApi("GET", "/activity-logs/users"),
	});
};

export const exportActivityLogsCsv = async (search: ActivityLogsSearch) => {
	const params = toParams(search);
	const qs = new URLSearchParams();
	if (params.actionType) qs.set("actionType", params.actionType);
	if (params.entityType) qs.set("entityType", params.entityType);
	if (params.userId) qs.set("userId", params.userId);
	if (params.search) qs.set("search", params.search);
	if (params.from) qs.set("from", params.from);
	if (params.to) qs.set("to", params.to);
	const query = qs.toString();
	const res = await fetch(
		`/api/v1/activity-logs/export${query ? `?${query}` : ""}`,
		{ credentials: "include" },
	);
	if (!res.ok) throw new Error(`Export failed (${res.status})`);
	const blob = await res.blob();
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = "activity-logs.csv";
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
};
