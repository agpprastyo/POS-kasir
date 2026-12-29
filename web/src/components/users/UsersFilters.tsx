import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { roleLabel, useRoleOptions } from "@/lib/api/query/role-options";

interface UsersFiltersProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	search: string | undefined;
	onSearch: (term: string) => void;
	role: string | undefined;
	onRoleChange: (role: string) => void;
}

export function UsersFilters({
	t,
	search,
	onSearch,
	role,
	onRoleChange,
}: UsersFiltersProps) {
	const roleOptions = useRoleOptions();
	return (
		<div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
			<div className="flex flex-1 items-center gap-2">
				<div className="relative w-full md:w-[300px]">
					<Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input
						type="search"
						placeholder={t("users.search_placeholder")}
						className="pl-8"
						defaultValue={search}
						onChange={(e) => onSearch(e.target.value)}
					/>
				</div>
				<Select value={role || "all"} onValueChange={onRoleChange}>
					<SelectTrigger className="w-full md:w-[150px]">
						<SelectValue placeholder={t("users.role_filter")} />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">{t("users.role_all")}</SelectItem>
						{roleOptions.map((r) => (
							<SelectItem key={r.id} value={r.name}>
								{roleLabel(t, r.name)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
		</div>
	);
}
