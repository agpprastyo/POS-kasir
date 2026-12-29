import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface ProductSearchProps {
	searchTerm: string;
	onSearchChange: (value: string) => void;
	selectedCategory: string;
	onCategoryChange: (category: string) => void;
	categories: { id: string; name: string }[];
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function ProductSearch({
	searchTerm,
	onSearchChange,
	selectedCategory,
	onCategoryChange,
	categories,
	t,
}: ProductSearchProps) {
	return (
		<div className="flex flex-col gap-4">
			<div className="relative">
				<Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
				<Input
					type="search"
					placeholder={t("order.search_placeholder")}
					className="pl-9"
					value={searchTerm}
					onChange={(e) => onSearchChange(e.target.value)}
				/>
			</div>

			<div className="px-0">
				<Tabs
					value={selectedCategory}
					onValueChange={onCategoryChange}
					className="w-full "
				>
					<TabsList className="w-full justify-start overflow-x-auto group-data-horizontal/tabs:h-auto p-1 text-sm border-none [scrollbar-width:thin]!">
						<TabsTrigger
							value="all"
							className="rounded-none px-4 h-11 shrink-0 flex-none data-[state=active]:bg-brand data-[state=active]:text-on-brand border"
						>
							{t("order.all_categories")}
						</TabsTrigger>
						{categories.map((category) => (
							<TabsTrigger
								key={category.id}
								value={category.id}
								className="rounded-none px-4 h-11 shrink-0 flex-none data-[state=active]:bg-brand data-[state=active]:text-on-brand border"
							>
								{category.name}
							</TabsTrigger>
						))}
					</TabsList>
				</Tabs>
			</div>
		</div>
	);
}
