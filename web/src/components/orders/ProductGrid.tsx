import { ChevronDown, Loader2 } from "lucide-react";

import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { Product } from "@/lib/api/query/products";
import { ProductCard } from "../products/ProductCard";

interface ProductGridProps {
	inStockProducts: Product[];
	outOfStockProducts: Product[];
	isLoadingDetailsId: string | null;
	onAddToCart: (product: Product) => void;
	cartQuantities?: Record<string, number>;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function ProductGrid({
	inStockProducts,
	outOfStockProducts,
	isLoadingDetailsId,
	onAddToCart,
	cartQuantities,
	t,
}: ProductGridProps) {
	return (
		<div className="lg:h-full lg:overflow-y-auto pb-24 lg:pb-0">
			<div className="p-4">
				<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 min-[1440px]:grid-cols-4 min-[1700px]:grid-cols-5 gap-4 pb-4">
					{inStockProducts.map((product) => {
						const qty = product.id ? (cartQuantities?.[product.id] ?? 0) : 0;
						return (
							<div
								key={product.id}
								onClick={() => onAddToCart(product)}
								className="relative h-full cursor-pointer transition-transform active:scale-[0.98]"
							>
								<ProductCard
									product={product}
									className={
										qty > 0 ? "border-brand hover:border-brand" : undefined
									}
								/>
								{qty > 0 && (
									<span
										data-testid="product-cart-qty"
										className="absolute top-2 right-2 z-10 min-w-6 h-6 px-1.5 flex items-center justify-center rounded-sharp bg-brand text-brand-foreground font-mono text-xs font-bold tabular-nums"
									>
										{qty}
									</span>
								)}
								{isLoadingDetailsId === product.id && (
									<div className="absolute inset-0 bg-background/50 flex items-center justify-center rounded-none z-10">
										<Loader2 className="h-8 w-8 animate-spin text-primary" />
									</div>
								)}
							</div>
						);
					})}
				</div>

				{outOfStockProducts.length > 0 && (
					<Collapsible defaultOpen={false} className="border-t">
						<CollapsibleTrigger className="group flex min-h-11 w-full items-center justify-between gap-2 py-2 text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">
							<span>
								{t("order.out_of_stock")} ({outOfStockProducts.length})
							</span>
							<ChevronDown
								aria-hidden="true"
								className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180"
							/>
						</CollapsibleTrigger>
						<CollapsibleContent>
							<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 min-[1440px]:grid-cols-4 min-[1700px]:grid-cols-5 gap-4 pb-4 pt-2 opacity-60 grayscale">
								{outOfStockProducts.map((product) => (
									<div
										key={product.id}
										className="relative h-full cursor-not-allowed"
									>
										<ProductCard product={product} />
									</div>
								))}
							</div>
						</CollapsibleContent>
					</Collapsible>
				)}

				{inStockProducts.length === 0 && outOfStockProducts.length === 0 && (
					<div className="h-40 flex items-center justify-center text-muted-foreground">
						{t("order.no_products")}
					</div>
				)}
			</div>
		</div>
	);
}
