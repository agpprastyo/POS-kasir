import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { User } from "@/lib/api/query/user";

interface UsersTableProps {
	users: User[];
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	renderActions: (user: User) => React.ReactNode;
}

export function UsersTable({ users, t, renderActions }: UsersTableProps) {
	return (
		<div className="rounded-sharp border bg-card">
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead className="w-20">{t("users.table.avatar")}</TableHead>
						<TableHead>{t("users.table.user")}</TableHead>
						<TableHead>{t("users.table.role")}</TableHead>
						<TableHead>{t("users.table.status")}</TableHead>
						<TableHead className="text-right">
							{t("users.table.actions")}
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{users.length === 0 ? (
						<TableRow>
							<TableCell colSpan={5} className="h-24 text-center">
								{t("users.table.empty")}
							</TableCell>
						</TableRow>
					) : (
						users.map((user) => (
							<TableRow key={user.id}>
								<TableCell>
									<Avatar className="h-9 w-9">
										<AvatarImage
											src={user.avatar || undefined}
											alt={user.username}
										/>
										<AvatarFallback>
											{user.username?.slice(0, 2).toUpperCase()}
										</AvatarFallback>
									</Avatar>
								</TableCell>
								<TableCell>
									<div className="flex flex-col">
										<span className="font-medium">{user.username}</span>
										<span className="text-sm text-muted-foreground">
											{user.email}
										</span>
									</div>
								</TableCell>
								<TableCell>
									<Badge variant="outline" className="capitalize">
										{t(`users.roles.${user.role}`, {
											defaultValue: user.role,
											skipInterpolation: true,
										})}
									</Badge>
								</TableCell>
								<TableCell>
									<Badge variant={user.is_active ? "default" : "destructive"}>
										{user.is_active
											? t("users.status.active")
											: t("users.status.inactive")}
									</Badge>
								</TableCell>
								<TableCell className="text-right">
									{renderActions(user)}
								</TableCell>
							</TableRow>
						))
					)}
				</TableBody>
			</Table>
		</div>
	);
}
