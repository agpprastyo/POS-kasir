import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
	title: ReactNode;
	subtitle?: ReactNode;
	actions?: ReactNode;
	className?: string;
	titleClassName?: string;
}

export function PageHeader({
	title,
	subtitle,
	actions,
	className,
	titleClassName,
}: PageHeaderProps) {
	return (
		<div
			className={cn(
				"flex flex-wrap items-center justify-between gap-4",
				className,
			)}
		>
			<div className="min-w-0">
				<h1
					className={cn(
						"break-words text-2xl font-bold tracking-tight font-heading",
						titleClassName,
					)}
				>
					{title}
				</h1>
				{subtitle && (
					<div className="text-sm text-muted-foreground">{subtitle}</div>
				)}
			</div>
			{actions && (
				<div className="flex flex-wrap items-center gap-2">{actions}</div>
			)}
		</div>
	);
}
