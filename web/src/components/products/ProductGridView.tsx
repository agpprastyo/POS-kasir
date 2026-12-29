import { Link } from "@tanstack/react-router";
import { ProductCard } from "./ProductCard";

interface ProductGridViewProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	products: any[];
	emptyMessage: string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	onRestore?: (product: any) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function ProductGridView({
	products,
	emptyMessage,
	onRestore,
}: ProductGridViewProps) {
	if (products.length === 0) {
		return (
			<div className="col-span-full h-24 flex items-center justify-center text-muted-foreground border rounded-sharp border-dashed">
				{emptyMessage}
			</div>
		);
	}

	return (
		<div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
			{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
			{products.map((product: any) =>
				onRestore ? (
					<ProductCard
						key={product.id}
						product={product}
						onRestore={onRestore}
					/>
				) : (
					<Link
						key={product.id}
						from="/$locale/product"
						to="/$locale/product/$id"
						params={(p) => ({ ...p, id: product.id })}
						search={(prev) => prev}
						className="block h-full"
					>
						<ProductCard product={product} />
					</Link>
				),
			)}
		</div>
	);
}
