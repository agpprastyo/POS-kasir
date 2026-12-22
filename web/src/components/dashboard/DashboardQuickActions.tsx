import { Link, useParams } from "@tanstack/react-router";
import { ArrowRight, FileText, Package } from "lucide-react";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import type { AccessUser } from "@/lib/auth/access";
import { canAccessRoute } from "@/lib/auth/permissions";

interface DashboardQuickActionsProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	user?: AccessUser | null;
}

const actionClass =
	"flex min-h-14 items-center gap-3 border border-hairline px-4 py-3 text-sm font-semibold transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function DashboardQuickActions({ t, user }: DashboardQuickActionsProps) {
	const { locale } = useParams({ strict: false }) as { locale?: string };
	const lang = locale ?? "id";
	const canProducts = canAccessRoute(user, "/$locale/product");
	const canReports = canAccessRoute(user, "/$locale/reports");
	if (!canProducts && !canReports) return null;

	return (
		<Card className="col-span-1 border border-hairline ring-0 lg:col-span-4">
			<CardHeader>
				<CardTitle className="text-base font-semibold">
					{t("dashboard.widgets.quick_actions")}
				</CardTitle>
				<CardDescription>
					{t("dashboard.widgets.quick_actions_desc")}
				</CardDescription>
			</CardHeader>
			<CardContent className="grid gap-3 md:grid-cols-2">
				{canProducts && (
					<Link
						to="/$locale/product"
						params={{ locale: lang }}
						search={{ page: 1, limit: 10, tab: "active" }}
						className={actionClass}
					>
						<Package className="h-4 w-4 shrink-0" />
						<span className="min-w-0 flex-1">
							{t("dashboard.widgets.manage_products")}
						</span>
						<ArrowRight className="h-4 w-4 shrink-0" />
					</Link>
				)}
				{canReports && (
					<Link
						to="/$locale/reports"
						params={{ locale: lang }}
						className={actionClass}
					>
						<FileText className="h-4 w-4 shrink-0" />
						<span className="min-w-0 flex-1">
							{t("dashboard.widgets.view_reports")}
						</span>
						<ArrowRight className="h-4 w-4 shrink-0" />
					</Link>
				)}
			</CardContent>
		</Card>
	);
}
