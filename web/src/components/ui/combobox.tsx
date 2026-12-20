import { ChevronDownIcon } from "lucide-react";
import { useId, useState } from "react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type ComboboxOption = {
	value: string;
	label: string;
	/** Second line, e.g. an email. Also matched by the local filter. */
	description?: string;
};

type ComboboxProps = {
	/** Selected value; undefined = the "All" row. */
	value: string | undefined;
	onChange: (value: string | undefined) => void;
	options: ComboboxOption[];
	/** Trigger text for the selected value when it is not in `options` (e.g. a deep link). */
	selectedLabel?: string;
	/** Label of the "All" row and of the trigger when nothing is selected. */
	allLabel: string;
	searchPlaceholder: string;
	emptyText: string;
	/** Set for server-side search: `options` are shown as given and the typed text is reported here. */
	onSearch?: (query: string) => void;
	"aria-label": string;
	className?: string;
};

// ponytail: Popover + listbox instead of cmdk (ui/command.tsx): cmdk adds ~5 KB gzip and the web bundle
// has ~1.8 KB headroom. Single select only; move to command.tsx when the budget allows.
export function Combobox({
	value,
	onChange,
	options,
	selectedLabel,
	allLabel,
	searchPlaceholder,
	emptyText,
	onSearch,
	"aria-label": ariaLabel,
	className,
}: ComboboxProps) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const id = useId();
	const label = value
		? (options.find((o) => o.value === value)?.label ?? selectedLabel ?? value)
		: allLabel;

	const q = query.trim().toLowerCase();
	const shown =
		onSearch || !q
			? options
			: options.filter((o) =>
					`${o.label} ${o.description ?? ""}`.toLowerCase().includes(q),
				);
	// Row 0 is the "All" row.
	const rows = [{ value: undefined, label: allLabel }, ...shown] as {
		value: string | undefined;
		label: string;
		description?: string;
	}[];

	const pick = (next: string | undefined) => {
		onChange(next);
		setOpen(false);
	};

	return (
		<Popover
			open={open}
			onOpenChange={(o) => {
				setOpen(o);
				setQuery("");
				setActive(0);
				onSearch?.("");
			}}
		>
			<PopoverTrigger asChild>
				<button
					type="button"
					role="combobox"
					aria-expanded={open}
					aria-haspopup="listbox"
					aria-controls={`${id}-list`}
					aria-label={ariaLabel}
					className={cn(
						"flex h-11 w-full items-center justify-between gap-1.5 rounded-sharp border border-input bg-input/20 px-2 py-1.5 text-left text-sm/relaxed whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30 dark:hover:bg-input/50",
						!value && "text-muted-foreground",
						className,
					)}
				>
					<span className="truncate">{label}</span>
					<ChevronDownIcon
						aria-hidden
						className="size-3.5 shrink-0 text-muted-foreground"
					/>
				</button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className="w-(--radix-popover-trigger-width) min-w-64 gap-0 p-1"
			>
				<input
					role="combobox"
					aria-expanded
					aria-controls={`${id}-list`}
					aria-activedescendant={`${id}-${active}`}
					aria-label={searchPlaceholder}
					placeholder={searchPlaceholder}
					value={query}
					onChange={(e) => {
						setQuery(e.target.value);
						setActive(0);
						onSearch?.(e.target.value);
					}}
					onKeyDown={(e) => {
						if (e.key === "ArrowDown" || e.key === "ArrowUp") {
							e.preventDefault();
							const n = rows.length;
							setActive((a) => (a + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
						} else if (e.key === "Enter") {
							e.preventDefault();
							pick(rows[active]?.value);
						}
					}}
					className="h-11 w-full rounded-sharp border border-input bg-input/20 px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 dark:bg-input/30"
				/>
				<div
					id={`${id}-list`}
					role="listbox"
					aria-label={ariaLabel}
					className="mt-1 max-h-72 overflow-y-auto"
				>
					{rows.map((r, i) => (
						<div
							key={r.value ?? "__all__"}
							id={`${id}-${i}`}
							role="option"
							tabIndex={-1}
							aria-selected={r.value === value}
							data-active={i === active}
							onMouseEnter={() => setActive(i)}
							onClick={() => pick(r.value)}
							onKeyDown={(e) => e.key === "Enter" && pick(r.value)}
							className="flex min-h-11 cursor-default flex-col justify-center rounded-sharp px-2.5 py-1.5 text-sm/relaxed data-[active=true]:bg-muted aria-selected:font-medium"
						>
							<span className="truncate">{r.label}</span>
							{r.description && (
								<span className="truncate text-xs text-muted-foreground">
									{r.description}
								</span>
							)}
						</div>
					))}
					{shown.length === 0 && q && (
						<div className="py-2 text-center text-sm text-muted-foreground">
							{emptyText}
						</div>
					)}
				</div>
			</PopoverContent>
		</Popover>
	);
}
