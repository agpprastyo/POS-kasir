import {
	Filter,
	LayoutGrid,
	LayoutList,
	Package,
	Search,
	Trash2,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Drawer,
	DrawerClose,
	DrawerContent,
	DrawerFooter,
	DrawerHeader,
	DrawerTitle,
	DrawerTrigger,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface ProductFiltersProps {
	trashCount: number;
	viewMode: "list" | "grid";
	onViewModeChange: (mode: "list" | "grid") => void;
	searchTerm: string;
	onSearchChange: (term: string) => void;
	category: number | undefined;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	categories: any[];
	onCategoryChange: (value: string) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	canReadTrash?: boolean;
}

export function ProductFilters({
	trashCount,
	viewMode,
	onViewModeChange,
	searchTerm,
	onSearchChange,
	category,
	categories,
	onCategoryChange,
	t,
	canReadTrash = true,
}: ProductFiltersProps) {
	const [drawerOpen, setDrawerOpen] = useState(false);

	return (
		<div className="w-full">
			<div className="flex items-center justify-between gap-2 mb-4">
				<TabsList className="flex-1 md:flex-none md:w-fit">
					<TabsTrigger value="active">
						<Package />
						<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
							{t("products.tabs.active")}
						</span>
					</TabsTrigger>
					{canReadTrash && (
						<TabsTrigger value="trash">
							<Trash2 />
							<span className="sr-only group-data-active/tab:not-sr-only md:not-sr-only">
								{t("products.tabs.trash", { count: trashCount })}
							</span>
						</TabsTrigger>
					)}
				</TabsList>

				<Tabs
					value={viewMode}
					onValueChange={(v) => onViewModeChange(v as "list" | "grid")}
					className="w-[104px]"
				>
					<TabsList className="grid w-full grid-cols-2">
						<TabsTrigger
							value="list"
							className="px-2"
							title={t("products.tabs.list")}
						>
							<LayoutList className="h-4 w-4" />
						</TabsTrigger>
						<TabsTrigger
							value="grid"
							className="px-2"
							title={t("products.tabs.grid")}
						>
							<LayoutGrid className="h-4 w-4" />
						</TabsTrigger>
					</TabsList>
				</Tabs>
			</div>

			{/* Filters */}
			<div className="mb-6 flex flex-row items-center gap-2 md:gap-4">
				<div className="relative flex-1 md:max-w-sm">
					<Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input
						type="search"
						placeholder={t("products.filters.search_placeholder")}
						className="pl-8"
						value={searchTerm}
						onChange={(e) => onSearchChange(e.target.value)}
					/>
				</div>

				{/* Mobile Filter Drawer (< md) */}
				<div className="md:hidden">
					<Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
						<DrawerTrigger asChild>
							<Button
								type="button"
								variant="outline"
								className="h-11 shrink-0 gap-1.5 rounded-sharp px-3"
							>
								<Filter className="h-4 w-4" />
								<span>{t("products.filters.category")}</span>
								{category && (
									<span className="inline-flex size-5 items-center justify-center rounded-sharp bg-brand font-mono text-xs text-on-brand tabular-nums">
										1
									</span>
								)}
							</Button>
						</DrawerTrigger>
						<DrawerContent>
							<DrawerHeader>
								<DrawerTitle>{t("products.filters.category")}</DrawerTitle>
							</DrawerHeader>
							<div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto px-4 pb-2">
								<button
									type="button"
									onClick={() => {
										onCategoryChange("all");
										setDrawerOpen(false);
									}}
									className={`flex h-11 w-full items-center justify-between border px-3 text-left text-sm transition-colors ${
										!category
											? "border-brand bg-brand/10 font-medium text-foreground"
											: "border-hairline bg-card text-muted-foreground"
									}`}
								>
									<span>{t("products.filters.category_all")}</span>
								</button>
								{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
								{categories.map((cat: any) => {
									const isActive = String(category) === String(cat.id);
									return (
										<button
											key={cat.id}
											type="button"
											onClick={() => {
												onCategoryChange(String(cat.id));
												setDrawerOpen(false);
											}}
											className={`flex h-11 w-full items-center justify-between border px-3 text-left text-sm transition-colors ${
												isActive
													? "border-brand bg-brand/10 font-medium text-foreground"
													: "border-hairline bg-card text-muted-foreground"
											}`}
										>
											<span className="truncate">{cat.name}</span>
										</button>
									);
								})}
							</div>
							<DrawerFooter className="grid grid-cols-2 gap-2">
								<Button
									type="button"
									variant="outline"
									className="h-11 w-full"
									onClick={() => {
										onCategoryChange("all");
										setDrawerOpen(false);
									}}
								>
									Reset
								</Button>
								<DrawerClose asChild>
									<Button type="button" className="h-11 w-full">
										{t("common.close") || "Tutup"}
									</Button>
								</DrawerClose>
							</DrawerFooter>
						</DrawerContent>
					</Drawer>
				</div>

				{/* Desktop Category Select (>= md) */}
				<div className="hidden md:block">
					<Select
						value={category ? String(category) : "all"}
						onValueChange={onCategoryChange}
					>
						<SelectTrigger className="w-[180px]">
							<Filter className="mr-2 h-4 w-4" />
							<SelectValue placeholder={t("products.filters.category")} />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="all">
								{t("products.filters.category_all")}
							</SelectItem>
							{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
							{categories.map((cat: any) => (
								<SelectItem key={cat.id} value={String(cat.id)}>
									{cat.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>
		</div>
	);
}
