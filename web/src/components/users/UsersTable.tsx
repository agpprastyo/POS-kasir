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
import { roleLabel } from "@/lib/api/query/role-options";
import type { User } from "@/lib/api/query/user";

interface UsersTableProps {
	users: User[];
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	renderActions: (user: User) => React.ReactNode;
}

export function UsersTable({ users, t, renderActions }: UsersTableProps) {
	const renderStatus = (isActive?: boolean | number) => (
		<span className="inline-flex items-center gap-1.5 bg-panel px-2 py-0.5 text-xs font-medium text-foreground">
			<span
				className={`size-2 shrink-0 ${isActive ? "bg-success" : "bg-destructive"}`}
			/>
			{isActive ? t("users.status.active") : t("users.status.inactive")}
		</span>
	);

	return (
		<>
			{/* Mobile card list (< md) */}
			<div className="flex flex-col gap-3 md:hidden">
				{users.length === 0 ? (
					<div className="flex h-24 items-center justify-center border border-hairline bg-card px-4 text-center text-sm text-muted-foreground">
						{t("users.table.empty")}
					</div>
				) : (
					users.map((user) => (
						<div
							key={user.id}
							className="flex flex-col gap-2.5 border border-hairline bg-card p-4"
						>
							<div className="flex items-center justify-between gap-2">
								<div className="flex min-w-0 items-center gap-2.5">
									<Avatar className="size-8 shrink-0">
										<AvatarImage
											src={user.avatar || undefined}
											alt={user.username}
										/>
										<AvatarFallback>
											{user.username?.slice(0, 2).toUpperCase()}
										</AvatarFallback>
									</Avatar>
									<div className="min-w-0">
										<div className="truncate text-sm font-medium text-foreground">
											{user.username}
										</div>
										<div className="truncate text-xs text-muted-foreground">
											{user.email}
										</div>
									</div>
								</div>
								<div className="shrink-0">{renderActions(user)}</div>
							</div>
							<div className="flex flex-wrap items-center gap-2">
								<Badge variant="outline" className="capitalize">
									{roleLabel(t, user.role ?? "")}
								</Badge>
								{renderStatus(user.is_active)}
							</div>
						</div>
					))
				)}
			</div>

			{/* Desktop table (>= md) */}
			<div className="hidden rounded-sharp border bg-card md:block">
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
											{roleLabel(t, user.role ?? "")}
										</Badge>
									</TableCell>
									<TableCell>{renderStatus(user.is_active)}</TableCell>
									<TableCell className="text-right">
										{renderActions(user)}
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</div>
		</>
	);
}
