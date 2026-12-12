import { useSuspenseQuery } from "@tanstack/react-query";
import { Package, Plus, Tag } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	type Category,
	categoriesListQueryOptions,
	useCreateCategoryMutation,
} from "@/lib/api/query/categories";
import { formatDate } from "@/lib/utils";
import { CategoryActions } from "./CategoryActions";
import { CategoryFormDialog } from "./CategoryFormDialog";

export function CategoriesCard() {
	const { t } = useTranslation();
	const { data: categories } = useSuspenseQuery(categoriesListQueryOptions());
	const categoriesList = Array.isArray(categories)
		? categories
		: // biome-ignore lint/suspicious/noExplicitAny: legacy any
			(categories as any)?.data || [];

	const createMutation = useCreateCategoryMutation();
	const canCreate = createMutation.isAllowed;

	const [isDialogOpen, setIsDialogOpen] = useState(false);
	const [selectedCategory, setSelectedCategory] = useState<Category | null>(
		null,
	);

	const openCreateModal = () => {
		setSelectedCategory(null);
		setIsDialogOpen(true);
	};

	const openEditModal = (category: Category) => {
		setSelectedCategory(category);
		setIsDialogOpen(true);
	};

	return (
		<>
			<Card>
				<CardHeader>
					<div className="flex items-center justify-between">
						<div>
							<CardTitle className="flex items-center gap-2">
								<Tag className="h-5 w-5" /> {t("settings.category.title")}
							</CardTitle>
							<CardDescription>
								{t("settings.category.description")}
							</CardDescription>
						</div>
						{canCreate && (
							<Button onClick={openCreateModal} size="sm">
								<Plus className="mr-2 h-4 w-4" />{" "}
								{t("settings.category.add_button")}
							</Button>
						)}
					</div>
				</CardHeader>
				<CardContent>
					<div className="@container rounded-sharp border">
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>{t("settings.category.table.name")}</TableHead>
									<TableHead className="hidden @lg:table-cell">
										{t("settings.category.table.description")}
									</TableHead>
									<TableHead className="hidden w-[150px] text-right @sm:table-cell">
										{t("settings.category.table.created_at")}
									</TableHead>
									<TableHead className="w-[1%] whitespace-nowrap text-right">
										{t("settings.category.table.actions")}
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{categoriesList.length === 0 ? (
									<TableRow>
										<TableCell
											colSpan={4}
											className="h-24 text-center text-muted-foreground"
										>
											{t("settings.category.table.empty")}
										</TableCell>
									</TableRow>
								) : (
									categoriesList.map((category: Category) => (
										<TableRow key={category.id}>
											<TableCell className="font-medium">
												<div className="flex items-center gap-2">
													<Package className="h-4 w-4 text-muted-foreground" />
													{category.name}
												</div>
											</TableCell>
											<TableCell
												className="hidden max-w-[240px] truncate text-muted-foreground text-sm @lg:table-cell"
												title={category.description ?? undefined}
											>
												{category.description || "-"}
											</TableCell>
											<TableCell className="hidden text-right text-muted-foreground text-sm @sm:table-cell">
												{category.created_at
													? formatDate(category.created_at)
													: "-"}
											</TableCell>
											<TableCell className="whitespace-nowrap text-right">
												<CategoryActions
													category={category}
													onEdit={() => openEditModal(category)}
												/>
											</TableCell>
										</TableRow>
									))
								)}
							</TableBody>
						</Table>
					</div>
				</CardContent>
			</Card>

			<CategoryFormDialog
				open={isDialogOpen}
				onOpenChange={setIsDialogOpen}
				categoryToEdit={selectedCategory}
			/>
		</>
	);
}
