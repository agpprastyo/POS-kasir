import { ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { useState } from "react";
import { ActivityLogDrawer } from "@/components/activity-logs/ActivityLogDrawer";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { ActivityLogRow } from "@/lib/api/query/activity-logs";
import { formatDateTime } from "@/lib/utils";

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
	return (
		<div className="space-y-4">
			<div className="rounded-sharp border">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{t("activity_logs.columns.date")}</TableHead>
							<TableHead>{t("activity_logs.columns.user")}</TableHead>
							<TableHead>{t("activity_logs.columns.action")}</TableHead>
							<TableHead>{t("activity_logs.columns.entity")}</TableHead>
							<TableHead>{t("activity_logs.columns.details")}</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{logs?.map((log: ActivityLogRow) => (
							<TableRow
								key={log.id}
								className="cursor-pointer"
								onClick={() => setSelectedId(log.id)}
							>
								<TableCell>{formatDateTime(log.createdAt)}</TableCell>
								<TableCell>
									<div className="font-medium">{log.userName}</div>
									<div className="text-sm text-muted-foreground">
										{t("activity_logs.table.id_prefix")}{" "}
										{log.userId?.substring(0, 8)}...
									</div>
								</TableCell>
								<TableCell>
									<span className="inline-flex items-center rounded-sharp border px-2.5 py-0.5 text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 border-transparent bg-primary text-primary-foreground hover:bg-primary/80">
										{t(`activity_logs.actions.${log.actionType}`, {
											defaultValue: log.actionType,
										})}
									</span>
								</TableCell>
								<TableCell>
									<div className="font-medium">{log.entityType}</div>
									<div className="text-sm text-muted-foreground">
										{log.entityId}
									</div>
								</TableCell>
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
										<span className="text-sm text-muted-foreground truncate max-w-[200px]">
											{JSON.stringify(log.details)}
										</span>
									</div>
								</TableCell>
							</TableRow>
						))}
						{(!logs || logs.length === 0) && (
							<TableRow>
								<TableCell colSpan={5} className="h-24 text-center">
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
