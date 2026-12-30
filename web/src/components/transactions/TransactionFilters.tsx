import { Check, User as UserIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Drawer,
	DrawerContent,
	DrawerHeader,
	DrawerTitle,
	DrawerTrigger,
} from "@/components/ui/drawer";
import { PageHeader } from "@/components/ui/page-header";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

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
	const [open, setOpen] = useState(false);
	const selectedLabel =
		selectedUserId === "all"
			? t("transactions.filter_user")
			: (users.find((u) => u.id === selectedUserId)?.username ??
				t("transactions.filter_user"));

	return (
		<PageHeader
			title={t("transactions.title")}
			subtitle={t("transactions.subtitle")}
			actions={
				showUserFilter && (
					<>
						{/* Mobile (< md): right Drawer */}
						<div className="w-full md:hidden">
							<Drawer direction="right" open={open} onOpenChange={setOpen}>
								<DrawerTrigger asChild>
									<Button
										type="button"
										variant="outline"
										className="h-11 w-full justify-start gap-2 rounded-sharp px-3 font-normal"
									>
										<UserIcon className="size-4 shrink-0 text-muted-foreground" />
										<span className="truncate">{selectedLabel}</span>
									</Button>
								</DrawerTrigger>
								<DrawerContent className="w-[85vw] max-w-xs">
									<DrawerHeader className="border-b border-hairline">
										<DrawerTitle>{t("transactions.filter_user")}</DrawerTitle>
									</DrawerHeader>
									<div className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
										<Button
											type="button"
											variant="ghost"
											onClick={() => {
												onUserChange("all");
												setOpen(false);
											}}
											className={cn(
												"h-11 w-full justify-between rounded-sharp px-3 font-normal",
												selectedUserId === "all" && "bg-muted font-medium",
											)}
										>
											<span className="truncate">
												{t("transactions.filter_user")}
											</span>
											{selectedUserId === "all" && (
												<Check className="size-4 shrink-0 text-foreground" />
											)}
										</Button>
										{users.map((user) => {
											const value = user.id || "";
											const active = selectedUserId === value;
											return (
												<Button
													key={user.id}
													type="button"
													variant="ghost"
													onClick={() => {
														onUserChange(value);
														setOpen(false);
													}}
													className={cn(
														"h-11 w-full justify-between rounded-sharp px-3 font-normal",
														active && "bg-muted font-medium",
													)}
												>
													<span className="truncate">{user.username}</span>
													{active && (
														<Check className="size-4 shrink-0 text-foreground" />
													)}
												</Button>
											);
										})}
									</div>
								</DrawerContent>
							</Drawer>
						</div>

						{/* Desktop (>= md): Select */}
						<div className="hidden md:block">
							<Select value={selectedUserId} onValueChange={onUserChange}>
								<SelectTrigger className="w-[200px] rounded-sharp">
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
						</div>
					</>
				)
			}
		/>
	);
}
