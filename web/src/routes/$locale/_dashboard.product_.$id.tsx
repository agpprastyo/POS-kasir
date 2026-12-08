import { createFileRoute } from "@tanstack/react-router";
import { ProductDetail } from "@/components/products/ProductDetail";
import { productsSearchSchema } from "@/components/products/searchSchema";
import { guardRoute } from "@/lib/auth/route-guard";

// `product_` (trailing underscore): sibling of the list route, not rendered inside it.
export const Route = createFileRoute("/$locale/_dashboard/product_/$id")({
	beforeLoad: guardRoute("/$locale/product"),
	validateSearch: (search) => productsSearchSchema.parse(search),
	component: ProductDetailPage,
});

function ProductDetailPage() {
	const { id } = Route.useParams() as { id: string };
	const search = Route.useSearch();
	return <ProductDetail id={id} search={search} />;
}
