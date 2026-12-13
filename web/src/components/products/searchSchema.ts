import {
	enumSearch,
	numSearch,
	optNumSearch,
	strSearch,
} from "@/lib/searchParams";

const TABS = ["active", "trash"] as const;

export type ProductsSearch = {
	page: number;
	limit: number;
	search?: string;
	category?: number;
	tab: "active" | "trash";
};

/** Search params of `/product`; the detail route carries them so "back" restores the list. */
export function validateProductsSearch(
	search: Record<string, unknown>,
): ProductsSearch {
	return {
		page: numSearch(search.page, 1),
		limit: numSearch(search.limit, 10, 1),
		search: strSearch(search.search),
		category: optNumSearch(search.category),
		tab: enumSearch(search.tab, TABS, "active"),
	};
}
