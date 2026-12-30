import { Package, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Product } from "@/lib/api/query/products";
import { cn, formatRupiah } from "@/lib/utils";

interface ProductCardProps {
	product: Product;
	onRestore?: (product: Product) => void;
	className?: string;
}

export function ProductCard({
	product,
	onRestore,
	className,
}: ProductCardProps) {
	const { t } = useTranslation();
	return (
		<div
			className={cn(
				"group relative flex h-full flex-col overflow-hidden rounded-sharp border border-hairline bg-card text-card-foreground transition-colors duration-150 hover:border-foreground/40",
				onRestore && "border-dashed bg-muted/30 opacity-75",
				className,
			)}
		>
			<div className="relative aspect-square w-full overflow-hidden bg-panel">
				{product.image_url ? (
					<img
						src={product.image_url}
						alt={product.name}
						className="h-full w-full object-cover"
					/>
				) : (
					<div className="flex h-full w-full items-center justify-center text-muted-foreground/20">
						<Package className="h-10 w-10" strokeWidth={1} />
					</div>
				)}

				{onRestore && (
					<div className="absolute top-2 right-2 z-10">
						<Button
							size="icon"
							variant="secondary"
							aria-label={t("products.actions.restore")}
							className="rounded-sharp bg-background hover:bg-accent hover:text-accent-foreground"
							onClick={(e) => {
								e.stopPropagation();
								onRestore(product);
							}}
						>
							<RotateCcw className="h-4 w-4" />
						</Button>
					</div>
				)}

				<div className="absolute top-2 left-2 z-10">
					{product.stock !== undefined && product.stock <= 5 && (
						<Badge
							variant={product.stock === 0 ? "destructive" : "secondary"}
							className={cn(
								"h-5 border-0 px-1.5 py-0 text-xs font-medium",
								product.stock !== 0 && "bg-background text-foreground/80",
							)}
						>
							{product.stock === 0
								? t("products.card.out_of_stock")
								: t("products.card.stock_left", { count: product.stock })}
						</Badge>
					)}
				</div>
			</div>

			<div className="flex flex-1 flex-col p-3">
				<div className="flex min-w-0 flex-1 flex-col gap-0.5">
					<h3
						className="line-clamp-2 break-words text-sm font-medium text-foreground"
						title={product.name}
					>
						{product.name}
					</h3>
					<p
						className="truncate text-xs font-normal text-muted-foreground"
						// biome-ignore lint/suspicious/noExplicitAny: legacy any
						title={(product as any).categories
							// biome-ignore lint/suspicious/noExplicitAny: legacy any
							?.map((c: any) => c.name)
							.join(", ")}
					>
						{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
						{(product as any).categories
							// biome-ignore lint/suspicious/noExplicitAny: legacy any
							?.map((c: any) => c.name)
							.join(", ") || t("products.card.uncategorized")}
					</p>
					<p className="mt-auto pt-2 font-mono text-sm font-medium tabular-nums text-foreground">
						{formatRupiah(product.price || 0)}
					</p>
				</div>
			</div>
		</div>
	);
}
