import {
	type ActivityAction,
	type ActivityEntity,
	type ActivityLog,
	type ActivityLogsQuery,
	type ActivityLogsResponse,
	activityAction,
	activityEntity,
} from "@pos-kasir/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useRBAC } from "@/lib/auth/rbac";
import { matches, utc } from "../adapters";
import { axiosInstance } from "../client";

export const ACTIVITY_ACTIONS = activityAction.options;
export const ACTIVITY_ENTITIES = activityEntity.options;

export const activityLogsSearchSchema = z.object({
	page: z.number().min(1).catch(1),
	limit: z.number().min(1).max(100).catch(10),
	search: z.string().optional(),
	start_date: z.string().optional(),
	end_date: z.string().optional(),
	user_id: z.string().optional(),
	entity_type: z
		.preprocess(
			(val) => (typeof val === "string" ? val.toUpperCase() : val),
			activityEntity.optional().catch(undefined),
		)
		.optional(),
	action_type: z
		.preprocess((val) => {
			if (typeof val !== "string") return val;
			const upper = val.toUpperCase();
			if (upper === "LOGIN") return "LOGIN_SUCCESS";
			if (upper === "LOGOUT") return undefined;
			return upper;
		}, activityAction.optional().catch(undefined))
		.optional(),
});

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
	from: p.start_date || undefined,
	to: p.end_date || undefined,
});

export const activityLogsListQueryOptions = (search: ActivityLogsSearch) =>
	queryOptions({
		queryKey: ["activity-logs", search],
		queryFn: async () => {
			const res = await axiosInstance.get<ActivityLogsResponse>(
				"/activity-logs",
				{ params: toParams(search) },
			);
			const { data, total, limit } = res.data;
			// ponytail: `search` only narrows the loaded page; the server has no text search. Add it there when needed.
			const logs = data
				.filter((l: ActivityLog) =>
					matches(
						search.search,
						l.userName,
						l.actionType,
						l.entityType,
						l.entityId,
						l.details,
					),
				)
				.map((l: ActivityLog) => ({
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
