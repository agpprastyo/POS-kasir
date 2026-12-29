import { Loader2, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useShiftContext } from "@/context/ShiftContext";
import { utc } from "@/lib/api/adapters";
import { useRBAC } from "@/lib/auth/rbac";
import { formatTime } from "@/lib/utils";

export function ShiftControl() {
	const {
		isShiftOpen,
		setOpenShiftModalOpen,
		setCloseShiftModalOpen,
		isLoading,
		shift,
	} = useShiftContext();
	const { t } = useTranslation();
	const { canAccessApi } = useRBAC();

	if (!canAccessApi("GET", "/shifts/current")) return null;

	if (isLoading) {
		return (
			<Button
				variant="outline"
				className="h-11 w-full justify-start gap-2"
				disabled
			>
				<Loader2 className="h-4 w-4 animate-spin" />
				<span className="truncate">
					{t("shift.loading", "Loading shift...")}
				</span>
			</Button>
		);
	}

	if (isShiftOpen) {
		return (
			<Button
				variant="outline"
				className="group h-11 w-full justify-between border-hairline hover:border-destructive hover:text-destructive focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
				onClick={() => setCloseShiftModalOpen(true)}
			>
				<div className="flex min-w-0 items-center gap-2">
					<span className="size-2 shrink-0 bg-success" aria-hidden="true" />
					<span className="truncate">
						{t("shift.register_open", "Register Open")}
					</span>
				</div>
				<span className="shrink-0 font-mono tabular-nums text-sm">
					{shift?.startTime ? formatTime(utc(shift.startTime)) : ""}
				</span>
			</Button>
		);
	}

	return (
		<Button
			variant="default"
			className="h-11 w-full justify-start gap-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring"
			onClick={() => setOpenShiftModalOpen(true)}
		>
			<Wallet className="h-4 w-4" />
			<span className="truncate">
				{t("shift.open_register", "Open Register")}
			</span>
		</Button>
	);
}
