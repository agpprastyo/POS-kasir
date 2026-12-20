import { Link, useNavigate } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { formatRupiah } from "@/lib/utils";

interface ProductTableProps {
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	products: any[];
	emptyMessage: string;
	isTrash?: boolean;
	canRestore?: boolean;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	onRestore?: (product: any) => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function ProductTable({
	products,
	emptyMessage,
	isTrash,
	canRestore,
	onRestore,
	t,
}: ProductTableProps) {
	const navigate = useNavigate({ from: "/$locale/product" });
	return (
		<div className="rounded-sharp border bg-card">
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead className="w-[80px] hidden sm:table-cell">
							{t("products.table.image")}
						</TableHead>
						<TableHead>{t("products.table.name")}</TableHead>
						<TableHead className="hidden md:table-cell">
							{t("products.table.category")}
						</TableHead>
						<TableHead className="hidden lg:table-cell">
							{t("products.table.barcode")}
						</TableHead>
						<TableHead className="hidden lg:table-cell">
							{t("products.table.sku")}
						</TableHead>
						<TableHead>{t("products.table.price")}</TableHead>
						<TableHead>{t("products.table.stock")}</TableHead>
						{isTrash && (
							<TableHead className="text-right">
								{t("products.table.actions")}
							</TableHead>
						)}
					</TableRow>
				</TableHeader>
				<TableBody>
					{products.length === 0 ? (
						<TableRow>
							<TableCell
								colSpan={isTrash ? 8 : 7}
								className="h-24 text-center text-muted-foreground"
							>
								{emptyMessage}
							</TableCell>
						</TableRow>
					) : (
						// biome-ignore lint/suspicious/noExplicitAny: legacy any
						products.map((product: any) => (
							<TableRow
								key={product.id}
								className={
									isTrash ? "opacity-70 bg-muted/30" : "cursor-pointer"
								}
								onClick={
									isTrash
										? undefined
										: (e) => {
												if ((e.target as HTMLElement).closest("a")) return;
												navigate({
													to: "/$locale/product/$id",
													params: (p) => ({ ...p, id: product.id }),
													search: (prev) => prev,
												});
											}
								}
							>
								<TableCell className="hidden sm:table-cell">
									<Avatar
										className={`h-10 w-10 rounded-sharp border ${isTrash ? "grayscale" : ""}`}
									>
										<AvatarImage
											src={product.image_url}
											alt={product.name}
											className="object-cover"
										/>
										<AvatarFallback className="rounded-sharp">
											<Package className="h-5 w-5 text-muted-foreground" />
										</AvatarFallback>
									</Avatar>
								</TableCell>
								<TableCell
									className={`font-medium ${isTrash ? "text-muted-foreground" : ""}`}
								>
									{isTrash ? (
										product.name
									) : (
										<Link
											from="/$locale/product"
											to="/$locale/product/$id"
											params={(p) => ({ ...p, id: product.id })}
											search={(prev) => prev}
											className="inline-flex min-h-11 items-center hover:underline"
										>
											{product.name}
										</Link>
									)}
								</TableCell>
								<TableCell className="hidden md:table-cell">
									<div className="flex flex-wrap gap-1">
										{/* biome-ignore lint/suspicious/noExplicitAny: legacy any */}
										{product.categories?.map((cat: any) => (
											<Badge
												key={cat.id}
												variant="outline"
												className={`text-sm ${isTrash ? "opacity-50" : ""}`}
											>
												{cat.name}
											</Badge>
										)) || "-"}
									</div>
								</TableCell>
								<TableCell className="hidden lg:table-cell text-muted-foreground">
									{product.barcode || "-"}
								</TableCell>
								<TableCell className="hidden lg:table-cell text-muted-foreground">
									{product.sku || "-"}
								</TableCell>
								<TableCell className={isTrash ? "text-muted-foreground" : ""}>
									{formatRupiah(product.price || 0)}
								</TableCell>
								<TableCell>
									{isTrash ? (
										<span className="text-muted-foreground">
											{product.stock}
										</span>
									) : (
										<Badge
											variant={
												product.stock && product.stock > 0
													? "secondary"
													: "destructive"
											}
										>
											{product.stock}
										</Badge>
									)}
								</TableCell>
								{isTrash && (
									<TableCell className="text-right">
										{canRestore && (
											<Button
												size="sm"
												variant="outline"
												onClick={() => onRestore?.(product)}
											>
												{t("products.actions.restore")}
											</Button>
										)}
									</TableCell>
								)}
							</TableRow>
						))
					)}
				</TableBody>
			</Table>
		</div>
	);
}
