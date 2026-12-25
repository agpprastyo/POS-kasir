import { Link, useParams } from "@tanstack/react-router";
import ShieldAlert from "lucide-react/dist/esm/icons/shield-alert";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

export function ForbiddenPage({ locale }: { locale?: string }) {
	const { t } = useTranslation();
	const params = useParams({ strict: false }) as { locale?: string };
	const lang = locale ?? params.locale ?? "id";

	return (
		<div
			role="alert"
			className="flex h-full min-h-[60vh] w-full flex-col items-center justify-center gap-4 px-4 text-center"
		>
			<div className="rounded-sharp bg-muted p-4">
				<ShieldAlert className="h-10 w-10 text-muted-foreground" />
			</div>
			<div className="space-y-2">
				<h1 className="text-3xl font-bold tracking-tight">
					{t("common.forbidden.title")}
				</h1>
				<p className="max-w-[500px] text-muted-foreground">
					{t("common.forbidden.description")}
				</p>
			</div>
			<Button asChild size="lg">
				<Link to="/$locale" params={{ locale: lang }}>
					{t("common.forbidden.go_home")}
				</Link>
			</Button>
		</div>
	);
}
