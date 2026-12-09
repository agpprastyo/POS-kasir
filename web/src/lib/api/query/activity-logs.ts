import { queryOptions, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { InternalActivitylogActivityLogListResponse } from "@/lib/api/generated";
import { useRBAC } from "@/lib/auth/rbac";
import { toActivityLogList, toActivityLogParams } from "../adapters";
import { axiosInstance } from "../client";

// Same values as the API (`api/src/lib/activity.ts`); the generated enums lag behind (no CUSTOMER, SETTINGS, SHIFT).
export const ACTIVITY_ACTIONS = [
	"CREATE",
	"UPDATE",
	"DELETE",
	"CANCEL",
	"PROCESS_PAYMENT",
	"LOGIN_SUCCESS",
	"LOGIN_FAILED",
] as const;
export const ACTIVITY_ENTITIES = [
	"PRODUCT",
	"CATEGORY",
	"PROMOTION",
	"ORDER",
	"USER",
	"CUSTOMER",
	"SETTINGS",
	"SHIFT",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];
export type ActivityEntity = (typeof ACTIVITY_ENTITIES)[number];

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
			z.enum(ACTIVITY_ENTITIES).optional().catch(undefined),
		)
		.optional(),
	action_type: z
		.preprocess((val) => {
			if (typeof val !== "string") return val;
			const upper = val.toUpperCase();
			if (upper === "LOGIN") return "LOGIN_SUCCESS";
			if (upper === "LOGOUT") return undefined;
			return upper;
		}, z.enum(ACTIVITY_ACTIONS).optional().catch(undefined))
		.optional(),
});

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

export const activityLogsListQueryOptions = (search: ActivityLogsSearch) =>
	queryOptions({
		queryKey: ["activity-logs", search],
		queryFn: async () => {
			const res = await axiosInstance.get("/activity-logs", {
				params: toActivityLogParams(search),
			});
			return toActivityLogList(
				res.data,
				search,
			) as InternalActivitylogActivityLogListResponse;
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
