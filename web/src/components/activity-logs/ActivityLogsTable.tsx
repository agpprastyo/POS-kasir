import { ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { useState } from "react";
import { ActivityLogDrawer } from "@/components/activity-logs/ActivityLogDrawer";
import { ColumnVisibilityMenu } from "@/components/ColumnVisibilityMenu";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { useColumnVisibility } from "@/hooks/useColumnVisibility";
import type { ActivityLogRow } from "@/lib/api/query/activity-logs";
import { formatDateTime } from "@/lib/utils";

export const ACTIVITY_LOG_COLUMNS_KEY = "activity-logs:columns";
const COLUMN_IDS = ["date", "user", "action", "entity", "details"] as const;

interface ActivityLogsTableProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	logs: ActivityLogRow[] | undefined;
	page: number;
	totalPages: number;
	onPageChange: (newPage: number) => void;
}

export function ActivityLogsTable({
	t,
	logs,
	page,
	totalPages,
	onPageChange,
}: ActivityLogsTableProps) {
	const [selectedId, setSelectedId] = useState<string>();
	const cols = useColumnVisibility(ACTIVITY_LOG_COLUMNS_KEY, COLUMN_IDS);
	return (
		<div className="space-y-4">
			<div className="flex justify-end">
				<ColumnVisibilityMenu
					state={cols}
					label={t("activity_logs.column_menu.label")}
					resetLabel={t("activity_logs.column_menu.reset")}
					columns={COLUMN_IDS.map((id) => ({
						id,
						label: t(`activity_logs.columns.${id}`),
					}))}
				/>
			</div>
			<div className="rounded-sharp border">
				<Table>
					<TableHeader>
						<TableRow>
							{cols.isVisible("date") && (
								<TableHead>{t("activity_logs.columns.date")}</TableHead>
							)}
							{cols.isVisible("user") && (
								<TableHead>{t("activity_logs.columns.user")}</TableHead>
							)}
							{cols.isVisible("action") && (
								<TableHead>{t("activity_logs.columns.action")}</TableHead>
							)}
							{cols.isVisible("entity") && (
								<TableHead>{t("activity_logs.columns.entity")}</TableHead>
							)}
							{cols.isVisible("details") && (
								<TableHead>{t("activity_logs.columns.details")}</TableHead>
							)}
						</TableRow>
					</TableHeader>
					<TableBody>
						{logs?.map((log: ActivityLogRow) => (
							<TableRow
								key={log.id}
								className="cursor-pointer"
								onClick={() => setSelectedId(log.id)}
							>
								{cols.isVisible("date") && (
									<TableCell>{formatDateTime(log.createdAt)}</TableCell>
								)}
								{cols.isVisible("user") && (
									<TableCell>
										<div className="font-medium">{log.userName}</div>
										<div className="text-sm text-muted-foreground">
											{t("activity_logs.table.id_prefix")}{" "}
											{log.userId?.substring(0, 8)}...
										</div>
									</TableCell>
								)}
								{cols.isVisible("action") && (
									<TableCell>
										<span className="inline-flex items-center bg-panel px-2 py-0.5 font-mono text-xs text-foreground">
											{t(`activity_logs.actions.${log.actionType}`, {
												defaultValue: log.actionType,
											})}
										</span>
									</TableCell>
								)}
								{cols.isVisible("entity") && (
									<TableCell>
										<div className="font-medium">{log.entityType}</div>
										<div className="text-sm text-muted-foreground">
											{log.entityId}
										</div>
									</TableCell>
								)}
								{cols.isVisible("details") && (
									<TableCell>
										<div className="flex items-center gap-2">
											<Button
												variant="ghost"
												size="sm"
												className="size-11 p-0"
												data-log-trigger={log.id}
												onClick={(e) => {
													e.stopPropagation();
													setSelectedId(log.id);
												}}
											>
												<Eye className="h-4 w-4" />
												<span className="sr-only">
													{t("activity_logs.table.view")}
												</span>
											</Button>
											<span className="max-w-[200px] truncate text-sm text-muted-foreground">
												{log.details && typeof log.details === "object"
													? Object.entries(
															log.details as Record<string, unknown>,
														)
															.slice(0, 2)
															.map(([k, v]) => `${k}: ${String(v ?? "-")}`)
															.join(" · ")
													: String(log.details ?? "-")}
											</span>
										</div>
									</TableCell>
								)}
							</TableRow>
						))}
						{(!logs || logs.length === 0) && (
							<TableRow>
								<TableCell
									colSpan={cols.visibleCount}
									className="h-24 text-center"
								>
									{t("common.no_results")}
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</div>

			{(totalPages || 1) > 1 && (
				<div className="flex items-center justify-end space-x-2 py-4">
					<Button
						variant="outline"
						size="sm"
						onClick={() => onPageChange(page - 1)}
						disabled={page <= 1}
					>
						<ChevronLeft className="h-4 w-4" />
						{t("common.previous")}
					</Button>
					<div className="text-sm font-medium">
						{t("common.page_info", {
							current: page,
							total: totalPages || 1,
						})}
					</div>
					<Button
						variant="outline"
						size="sm"
						onClick={() => onPageChange(page + 1)}
						disabled={page >= (totalPages || 1)}
					>
						{t("common.next")}
						<ChevronRight className="h-4 w-4" />
					</Button>
				</div>
			)}

			<ActivityLogDrawer
				log={logs?.find((l) => l.id === selectedId)}
				onClose={() => setSelectedId(undefined)}
			/>
		</div>
	);
}
