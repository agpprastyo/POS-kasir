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
					<>
						<UserIcon className="h-4 w-4 text-muted-foreground" />
						<Select value={selectedUserId} onValueChange={onUserChange}>
							<SelectTrigger className="w-[180px] rounded-sharp">
								<SelectValue placeholder={t("transactions.filter_user")} />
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
					</>
				)
			}
		/>
	);
}
