import { ProductCard } from "./ProductCard";

interface ProductGridViewProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	products: any[];
	emptyMessage: string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	onEdit?: (product: any) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	onRestore?: (product: any) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	hasActions?: boolean;
}

export function ProductGridView({
	products,
	emptyMessage,
	onEdit,
	onRestore,
	hasActions = true,
}: ProductGridViewProps) {
	if (products.length === 0) {
		return (
			<div className="col-span-full h-24 flex items-center justify-center text-muted-foreground border rounded-md border-dashed">
				{emptyMessage}
			</div>
		);
	}

	return (
		<div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
			{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
			{products.map((product: any) => (
				<ProductCard
					key={product.id}
					product={product}
					onEdit={onEdit}
					onRestore={onRestore}
					hasActions={hasActions}
				/>
			))}
		</div>
	);
}
