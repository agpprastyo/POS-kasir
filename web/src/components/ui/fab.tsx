import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface FloatingActionButtonProps {
	label: string;
	onClick: () => void;
	className?: string;
}

/**
 * Swiss-Industrial contextual FAB for mobile (< md).
 * Paired with a desktop-only (`hidden md:inline-flex`) header button.
 */
export function FloatingActionButton({
	label,
	onClick,
	className,
}: FloatingActionButtonProps) {
	return (
		<Button
			type="button"
			onClick={onClick}
			aria-label={label}
			className={cn(
				"fixed right-4 bottom-6 z-30 h-12 rounded-sharp px-4 md:hidden",
				className,
			)}
		>
			<Plus className="h-5 w-5" />
			<span>{label}</span>
		</Button>
	);
}
