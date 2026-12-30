import { Download, Loader2, MoreVertical, Plus, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/ui/page-header";
import {
	exportProductsCsv,
	useImportProductsCsvMutation,
} from "@/lib/api/query/products";
import { toast } from "@/lib/toast";

interface ProductHeaderProps {
	canCreate: boolean;
	openCreateModal: () => void;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
}

export function ProductHeader({
	canCreate,
	openCreateModal,
	t,
}: ProductHeaderProps) {
	const fileInputRef = useRef<HTMLInputElement | null>(null);
	const [exporting, setExporting] = useState(false);
	const importMutation = useImportProductsCsvMutation();

	const handleExport = async () => {
		setExporting(true);
		try {
			await exportProductsCsv();
		} catch {
			toast.error(t("products.csv_export_error"));
		} finally {
			setExporting(false);
		}
	};

	const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;
		try {
			const csv = await file.text();
			const res = await importMutation.mutateAsync({ csv, upsertBySku: true });
			toast.success(
				t("products.csv_import_success", {
					created: res.created,
					updated: res.updated,
					errors: res.errors.length,
				}),
			);
		} catch {
			toast.error(t("products.csv_import_error"));
		}
	};

	return (
		<PageHeader
			title={t("products.title")}
			subtitle={t("products.description")}
			actions={
				<div className="flex items-center gap-2">
					{canCreate && (
						<input
							ref={fileInputRef}
							type="file"
							accept=".csv,text/csv"
							className="hidden"
							onChange={handleFileChange}
						/>
					)}

					<div className="md:hidden">
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									type="button"
									variant="outline"
									size="icon"
									aria-label="Menu lainnya"
									className="h-11 w-11 rounded-sharp"
								>
									<MoreVertical className="h-4 w-4" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								<DropdownMenuItem onClick={handleExport} disabled={exporting}>
									{exporting ? (
										<Loader2 className="mr-2 h-4 w-4 animate-spin" />
									) : (
										<Download className="mr-2 h-4 w-4" />
									)}
									{t("products.export_csv")}
								</DropdownMenuItem>
								{canCreate && (
									<DropdownMenuItem
										onClick={() => fileInputRef.current?.click()}
										disabled={importMutation.isPending}
									>
										{importMutation.isPending ? (
											<Loader2 className="mr-2 h-4 w-4 animate-spin" />
										) : (
											<Upload className="mr-2 h-4 w-4" />
										)}
										{t("products.import_csv")}
									</DropdownMenuItem>
								)}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>

					<div className="hidden items-center gap-2 md:flex">
						<Button
							type="button"
							variant="outline"
							onClick={handleExport}
							disabled={exporting}
							className="rounded-sharp"
						>
							{exporting ? (
								<Loader2 className="mr-2 h-4 w-4 animate-spin" />
							) : (
								<Download className="mr-2 h-4 w-4" />
							)}
							{t("products.export_csv")}
						</Button>
						{canCreate && (
							<>
								<Button
									type="button"
									variant="outline"
									onClick={() => fileInputRef.current?.click()}
									disabled={importMutation.isPending}
									className="rounded-sharp"
								>
									{importMutation.isPending ? (
										<Loader2 className="mr-2 h-4 w-4 animate-spin" />
									) : (
										<Upload className="mr-2 h-4 w-4" />
									)}
									{t("products.import_csv")}
								</Button>
								<Button onClick={openCreateModal} className="rounded-sharp">
									<Plus className="mr-2 h-4 w-4" /> {t("products.add_button")}
								</Button>
							</>
						)}
					</div>
				</div>
			}
		/>
	);
}
