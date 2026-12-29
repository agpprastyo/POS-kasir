import { User as UserIcon } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";

interface TransactionFiltersProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	users: any[];
	showUserFilter?: boolean;
	selectedUserId: string;
	onUserChange: (value: string) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function TransactionFilters({
	users,
	showUserFilter = true,
	selectedUserId,
	onUserChange,
	t,
}: TransactionFiltersProps) {
	return (
		<PageHeader
			title={t("transactions.title")}
			subtitle={t("transactions.subtitle")}
			actions={
				showUserFilter && (
					<Select value={selectedUserId} onValueChange={onUserChange}>
						<SelectTrigger className="w-full rounded-sharp sm:w-[200px]">
							<div className="flex min-w-0 items-center gap-2">
								<UserIcon className="size-4 shrink-0 text-muted-foreground" />
								<SelectValue placeholder={t("transactions.filter_user")} />
							</div>
						</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">
									{t("transactions.filter_user")}
								</SelectItem>
								{users.map((user) => (
									<SelectItem key={user.id} value={user.id || ""}>
										{user.username}
									</SelectItem>
								))}
						</SelectContent>
					</Select>
				)
			}
		/>
	);
}
