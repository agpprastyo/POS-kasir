import { Link, useParams } from "@tanstack/react-router";
import { FileText, Package } from "lucide-react";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { canAccessRoute } from "@/lib/auth/permissions";

interface DashboardQuickActionsProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	role?: string;
}

export function DashboardQuickActions({ t, role }: DashboardQuickActionsProps) {
	const { locale } = useParams({ strict: false }) as { locale?: string };
	const lang = locale ?? "id";
	const canProducts = canAccessRoute(role, "/$locale/product");
	const canReports = canAccessRoute(role, "/$locale/reports");
	if (!canProducts && !canReports) return null;

	return (
		<Card className="col-span-1 lg:col-span-4 border-0 shadow-sm">
			<CardHeader>
				<CardTitle>{t("dashboard.widgets.quick_actions")}</CardTitle>
				<CardDescription>
					{t("dashboard.widgets.quick_actions_desc")}
				</CardDescription>
			</CardHeader>
			<CardContent className="grid gap-4 md:grid-cols-2">
				{canProducts && (
					<Link
						to="/$locale/product"
						params={{ locale: lang }}
						search={{ page: 1, limit: 10, tab: "active" }}
						className="group h-28 flex flex-col gap-3 items-center justify-center rounded-2xl border-2 border-dashed border-border/60 bg-muted/20 transition-all duration-300 hover:border-primary/40 hover:bg-primary/5 hover:shadow-md"
					>
						<div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
							<Package className="h-6 w-6 text-primary" />
						</div>
						<span className="text-sm font-semibold">
							{t("dashboard.widgets.manage_products")}
						</span>
					</Link>
				)}
				{canReports && (
					<Link
						to="/$locale/reports"
						params={{ locale: lang }}
						className="group h-28 flex flex-col gap-3 items-center justify-center rounded-2xl border-2 border-dashed border-border/60 bg-muted/20 transition-all duration-300 hover:border-amber/40 hover:bg-amber/5 hover:shadow-md"
					>
						<div className="h-12 w-12 rounded-xl bg-amber/10 flex items-center justify-center group-hover:bg-amber/20 transition-colors">
							<FileText className="h-6 w-6 text-amber" />
						</div>
						<span className="text-sm font-semibold">
							{t("dashboard.widgets.view_reports")}
						</span>
					</Link>
				)}
			</CardContent>
		</Card>
	);
}
