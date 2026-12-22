import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Plus, User } from "lucide-react";
import { useState } from "react";
import { CustomerFormDialog } from "@/components/customers/CustomerFormDialog";
import {
	Command,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/components/ui/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	type Customer,
	useCustomerDetailQuery,
	useCustomerSearchQuery,
} from "@/lib/api/query/customers";
import { useRBAC } from "@/lib/auth/rbac";

const label = (c: Customer) => (c.phone ? `${c.name} (${c.phone})` : c.name);

export function CustomerPicker({
	t,
	selectedCustomerId,
	onSelect,
}: {
	// biome-ignore lint/suspicious/noExplicitAny: same loose t as CartContent
	t: any;
	selectedCustomerId: string | null;
	onSelect: (id: string | null) => void;
}) {
	const [open, setOpen] = useState(false);
	const [term, setTerm] = useState("");
	const [adding, setAdding] = useState(false);
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const search = useCustomerSearchQuery(term);
	const detail = useCustomerDetailQuery(selectedCustomerId ?? "");
	const rows = search.data ?? [];
	// Selected customer may be outside the current results: the by-id query still names it.
	const selected =
		rows.find((c) => c.id === selectedCustomerId) ?? detail.data ?? undefined;

	const pick = (c: Customer | null) => {
		onSelect(c?.id ?? null);
		setOpen(false);
	};

	return (
		<>
			<Popover
				open={open}
				onOpenChange={(o) => {
					setOpen(o);
					setTerm("");
				}}
			>
				<PopoverTrigger asChild>
					<button
						type="button"
						role="combobox"
						aria-expanded={open}
						aria-label={t("order.select_customer")}
						className="flex h-11 w-full items-center justify-between gap-2 rounded-sharp border border-input bg-input/20 px-2 py-1.5 text-left text-sm/relaxed outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
					>
						<span className="flex min-w-0 items-center gap-2">
							<User className="h-4 w-4 shrink-0" />
							<span className="truncate">
								{selectedCustomerId
									? selected
										? label(selected)
										: selectedCustomerId
									: t("order.walk_in")}
							</span>
						</span>
						<ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-50" />
					</button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					className="w-(--radix-popover-trigger-width) min-w-64 gap-0 p-0"
				>
					<Command shouldFilter={false}>
						<CommandInput
							value={term}
							onValueChange={setTerm}
							placeholder={t("order.customer_search")}
						/>
						<CommandList>
							<CommandGroup>
								<CommandItem value="walk_in" onSelect={() => pick(null)}>
									{t("order.walk_in")}
								</CommandItem>
								{rows.map((c) => (
									<CommandItem
										key={c.id}
										value={c.id}
										data-checked={c.id === selectedCustomerId}
										onSelect={() => pick(c)}
									>
										<span className="truncate">{label(c)}</span>
									</CommandItem>
								))}
							</CommandGroup>
							{!search.isFetching && rows.length === 0 && (
								<p className="py-3 text-center text-sm text-muted-foreground">
									{t("order.customer_none")}
								</p>
							)}
							{!search.isFetching &&
								rows.length === 0 &&
								canAccessApi("POST", "/customers") && (
									<CommandGroup>
										<CommandItem
											value="add_new"
											onSelect={() => {
												setOpen(false);
												setAdding(true);
											}}
										>
											<Plus />
											{t("order.customer_add")}
										</CommandItem>
									</CommandGroup>
								)}
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
			<CustomerFormDialog
				open={adding}
				onOpenChange={setAdding}
				customerToEdit={null}
				onCreated={(c) => {
					qc.setQueryData(["customers", "detail", c.id], c);
					onSelect(c.id ?? null);
				}}
			/>
		</>
	);
}
