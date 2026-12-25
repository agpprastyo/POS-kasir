import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Plus, Search, User } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { CustomerFormDialog } from "@/components/customers/CustomerFormDialog";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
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
import { cn } from "@/lib/utils";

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
	const [activeRaw, setActive] = useState(0);
	const id = useId();
	const qc = useQueryClient();
	const { canAccessApi } = useRBAC();
	const search = useCustomerSearchQuery(term);
	const detail = useCustomerDetailQuery(selectedCustomerId ?? "");
	const rows = search.data ?? [];
	// Selected customer may be outside the current results: the by-id query still names it.
	const selected =
		rows.find((c) => c.id === selectedCustomerId) ?? detail.data ?? undefined;

	const triggerText = selectedCustomerId
		? selected
			? label(selected)
			: t("order.select_customer")
		: t("order.walk_in");
	const settled = !search.isFetching && !search.isError && rows.length === 0;

	const pick = (c: Customer | null) => {
		onSelect(c?.id ?? null);
		setOpen(false);
	};
	const add = () => {
		setOpen(false);
		setAdding(true);
	};
	// ponytail: Popover + listbox instead of cmdk (server-side search, so no client filter/ranking).
	const canAdd = settled && canAccessApi("POST", "/customers");
	const items: { key?: string; node: React.ReactNode; run: () => void }[] = [
		{ key: "walk_in", node: t("order.walk_in"), run: () => pick(null) },
		...rows.map((c) => ({
			key: c.id,
			node: <span className="truncate">{label(c)}</span>,
			run: () => pick(c),
		})),
		...(canAdd
			? [
					{
						key: "add_new",
						node: (
							<>
								<Plus />
								{t("order.customer_add")}
							</>
						),
						run: add,
					},
				]
			: []),
	];

	const active = Math.min(activeRaw, items.length - 1);
	useEffect(() => {
		document
			.getElementById(`${id}-${active}`)
			?.scrollIntoView({ block: "nearest" });
	}, [id, active]);

	return (
		<>
			<Popover
				open={open}
				onOpenChange={(o) => {
					setOpen(o);
					setTerm("");
					setActive(0);
				}}
			>
				<PopoverTrigger asChild>
					<button
						type="button"
						role="combobox"
						aria-expanded={open}
						aria-label={`${t("order.select_customer")}: ${triggerText}`}
						className="flex h-11 w-full items-center justify-between gap-2 rounded-sharp border border-input bg-input/20 px-2 py-1.5 text-left text-sm/relaxed outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
					>
						<span className="flex min-w-0 items-center gap-2">
							<User className="h-4 w-4 shrink-0" />
							<span className="truncate">{triggerText}</span>
						</span>
						<ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-50" />
					</button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					className="w-(--radix-popover-trigger-width) min-w-64 gap-0 p-0"
				>
					<div data-slot="command-input-wrapper" className="p-1 pb-0">
						<InputGroup className="h-11! bg-input/20 dark:bg-input/30">
							<input
								role="combobox"
								aria-expanded
								aria-controls={`${id}-list`}
								aria-activedescendant={`${id}-${active}`}
								aria-autocomplete="list"
								autoComplete="off"
								autoCorrect="off"
								spellCheck={false}
								value={term}
								onChange={(e) => {
									setTerm(e.target.value);
									setActive(0);
								}}
								onKeyDown={(e) => {
									if (e.key === "ArrowDown" || e.key === "ArrowUp") {
										e.preventDefault();
										const n = items.length;
										setActive(
											(a) => (a + (e.key === "ArrowDown" ? 1 : n - 1)) % n,
										);
									} else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
										e.preventDefault();
										items[active]?.run();
									}
								}}
								placeholder={t("order.customer_search")}
								aria-label={t("order.customer_search")}
								className="w-full text-sm/relaxed outline-hidden"
							/>
							<InputGroupAddon>
								<Search className="size-3.5 shrink-0 opacity-50" />
							</InputGroupAddon>
						</InputGroup>
					</div>
					<div
						id={`${id}-list`}
						role="listbox"
						aria-label={t("order.customer_search")}
						className="no-scrollbar max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto p-1 outline-none"
					>
						{items.map((it, i) => (
							<div
								key={it.key}
								id={`${id}-${i}`}
								role="option"
								tabIndex={-1}
								aria-selected={i === active}
								data-active={i === active}
								data-checked={it.key === selectedCustomerId}
								onMouseEnter={() => setActive(i)}
								onClick={it.run}
								onKeyDown={(e) => e.key === "Enter" && it.run()}
								className={cn(
									"group/item relative flex min-h-11 cursor-default items-center gap-2 rounded-sharp px-2.5 py-1.5 text-sm/relaxed select-none data-[active=true]:bg-muted [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
									it.key === "add_new" && "mt-1",
								)}
							>
								{it.node}
								<Check className="ml-auto opacity-0 group-data-[checked=true]/item:opacity-100" />
							</div>
						))}
						{search.isError && (
							<p
								role="alert"
								className="py-3 text-center text-sm text-destructive"
							>
								{t("common.error.load_failed", {
									message: search.error.message,
								})}
							</p>
						)}
						{settled && (
							<p className="py-3 text-center text-sm text-muted-foreground">
								{t("order.customer_none")}
							</p>
						)}
					</div>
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
