import { Copy } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/components/ui/sheet";
import {
	type ActivityLogRow,
	useActivityLogUsers,
} from "@/lib/api/query/activity-logs";
import { toast } from "@/lib/toast";
import { formatDateTime, intlLocale } from "@/lib/utils";

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	["day", 86_400_000],
	["hour", 3_600_000],
	["minute", 60_000],
];

const relative = (iso: string) => {
	const diff = new Date(iso).getTime() - Date.now();
	const rtf = new Intl.RelativeTimeFormat(intlLocale(), { numeric: "auto" });
	for (const [unit, ms] of UNITS)
		if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
	return rtf.format(0, "minute");
};

const isObj = (v: unknown): v is Record<string, unknown> =>
	typeof v === "object" && v !== null && !Array.isArray(v);

/** Raw text as stored: malformed JSON stays a string, everything else is re-serialised. */
export const rawDetails = (d: unknown) =>
	typeof d === "string" ? d : JSON.stringify(d, null, 2);

const scalar = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

function DetailsView({ details }: { details: unknown }) {
	const { t } = useTranslation();
	if (details === undefined || (isObj(details) && !Object.keys(details).length))
		return (
			<p className="text-sm text-muted-foreground">
				{t("activity_logs.drawer.no_details")}
			</p>
		);
	if (!isObj(details))
		return (
			<pre className="whitespace-pre-wrap break-all rounded-sharp bg-muted p-2 text-sm">
				{rawDetails(details)}
			</pre>
		);
	return (
		<dl className="space-y-2 text-sm">
			{Object.entries(details).map(([k, v]) => (
				<div key={k}>
					<dt className="text-muted-foreground">{k}</dt>
					<dd className="break-words font-medium">
						{typeof v === "object" && v !== null ? (
							<details>
								<summary className="cursor-pointer">
									{Array.isArray(v) ? `[${v.length}]` : "{…}"}
								</summary>
								<pre className="mt-1 whitespace-pre-wrap break-all rounded-sharp bg-muted p-2 text-sm font-normal">
									{JSON.stringify(v, null, 2)}
								</pre>
							</details>
						) : (
							scalar(v)
						)}
					</dd>
				</div>
			))}
		</dl>
	);
}

function UserEmail({ log }: { log: ActivityLogRow }) {
	const { data } = useActivityLogUsers(log.userName ?? "");
	const email = data?.find((u) => u.id === log.userId)?.email;
	return email ? (
		<div className="text-muted-foreground break-all">{email}</div>
	) : null;
}

interface ActivityLogDrawerProps {
	log: ActivityLogRow | undefined;
	onClose: () => void;
}

export function ActivityLogDrawer({ log, onClose }: ActivityLogDrawerProps) {
	const { t } = useTranslation();
	const lastId = useRef<string | undefined>(undefined);
	if (log) lastId.current = log.id;
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(rawDetails(log?.details));
			toast.success(t("activity_logs.drawer.copied"));
		} catch {
			toast.error(t("activity_logs.drawer.copy_failed"));
		}
	};
	return (
		<Sheet open={!!log} onOpenChange={(o) => !o && onClose()}>
			<SheetContent
				className="overflow-y-auto"
				onCloseAutoFocus={(e) => {
					e.preventDefault();
					document
						.querySelector<HTMLElement>(
							`[data-log-trigger="${lastId.current}"]`,
						)
						?.focus();
				}}
			>
				{log && (
					<>
						<SheetHeader>
							<SheetTitle>{t("activity_logs.drawer.title")}</SheetTitle>
							<SheetDescription>
								{formatDateTime(log.createdAt)} · {relative(log.createdAt)}
							</SheetDescription>
						</SheetHeader>
						<div className="space-y-4 px-6 pb-6 text-sm">
							<section>
								<h3 className="text-muted-foreground">
									{t("activity_logs.columns.user")}
								</h3>
								<div className="font-medium">{log.userName ?? "-"}</div>
								<UserEmail log={log} />
							</section>
							<section className="flex flex-wrap gap-2">
								<Badge>
									{t(`activity_logs.actions.${log.actionType}`, {
										defaultValue: log.actionType,
									})}
								</Badge>
								<Badge variant="outline">
									{t(`activity_logs.entities.${log.entityType}`, {
										defaultValue: log.entityType,
									})}
								</Badge>
							</section>
							<section>
								<h3 className="text-muted-foreground">
									{t("activity_logs.drawer.entity_id")}
								</h3>
								<div className="break-all font-medium">{log.entityId}</div>
							</section>
							<section className="space-y-2">
								<div className="flex items-center justify-between gap-2">
									<h3 className="text-muted-foreground">
										{t("activity_logs.columns.details")}
									</h3>
									{log.details !== undefined && (
										<Button variant="outline" size="sm" onClick={copy}>
											<Copy className="h-4 w-4" />
											{t("activity_logs.drawer.copy")}
										</Button>
									)}
								</div>
								<DetailsView details={log.details} />
							</section>
						</div>
					</>
				)}
			</SheetContent>
		</Sheet>
	);
}
