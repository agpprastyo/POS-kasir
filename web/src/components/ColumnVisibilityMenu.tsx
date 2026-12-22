import { Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { useColumnVisibility } from "@/hooks/useColumnVisibility";

interface ColumnVisibilityMenuProps {
	columns: readonly { id: string; label: string }[];
	state: ReturnType<typeof useColumnVisibility>;
	label: string;
	resetLabel: string;
}

export function ColumnVisibilityMenu({
	columns,
	state,
	label,
	resetLabel,
}: ColumnVisibilityMenuProps) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button variant="outline" size="sm" className="min-h-11">
					<Columns3 className="h-4 w-4" />
					{label}
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				{columns.map((c) => (
					<DropdownMenuCheckboxItem
						key={c.id}
						checked={state.isVisible(c.id)}
						disabled={state.isVisible(c.id) && state.visibleCount <= 1}
						onSelect={(e) => e.preventDefault()}
						onCheckedChange={() => state.toggle(c.id)}
					>
						{c.label}
					</DropdownMenuCheckboxItem>
				))}
				<DropdownMenuSeparator />
				<DropdownMenuItem disabled={state.isDefault} onSelect={state.reset}>
					{resetLabel}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
