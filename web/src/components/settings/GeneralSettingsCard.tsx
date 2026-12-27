import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	useGeneralSettingsQuery,
	useUpdateGeneralSettingsMutation,
} from "@/lib/api/query/settings";
import { toast } from "@/lib/toast";

export function GeneralSettingsCard() {
	const { t } = useTranslation();
	const { data, isLoading } = useGeneralSettingsQuery();
	const mutation = useUpdateGeneralSettingsMutation();
	const [appName, setAppName] = useState("");
	const [timezone, setTimezone] = useState("Asia/Jakarta");

	useEffect(() => {
		if (data) {
			setAppName(data.appName);
			setTimezone(data.timezone);
		}
	}, [data]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			await mutation.mutateAsync({ appName, timezone });
			toast.success(t("settings.general.saved"));
		} catch {
			toast.error(t("settings.general.save_failed"));
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{t("settings.general.title")}</CardTitle>
				<CardDescription>{t("settings.general.description")}</CardDescription>
			</CardHeader>
			<CardContent>
				<form onSubmit={handleSubmit} className="space-y-4 max-w-md">
					<div className="space-y-2">
						<Label htmlFor="general-app-name">
							{t("settings.general.app_name")}
						</Label>
						<Input
							id="general-app-name"
							value={appName}
							onChange={(e) => setAppName(e.target.value)}
							disabled={isLoading || mutation.isPending}
							required
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="general-timezone">
							{t("settings.general.timezone")}
						</Label>
						<Input
							id="general-timezone"
							value={timezone}
							onChange={(e) => setTimezone(e.target.value)}
							placeholder="Asia/Jakarta"
							disabled={isLoading || mutation.isPending}
							required
						/>
					</div>
					<Button
						type="submit"
						disabled={isLoading || mutation.isPending || !mutation.isAllowed}
					>
						{mutation.isPending
							? t("settings.general.saving")
							: t("settings.general.save")}
					</Button>
				</form>
			</CardContent>
		</Card>
	);
}
