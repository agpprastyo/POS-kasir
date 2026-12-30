import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { MarginAnalysisRow } from "@/lib/api/query/reports";

interface MarginAnalysisReportProps {
	data: MarginAnalysisRow[];
	isLoading: boolean;
	minMarginPercent: number;
	targetMarginPercent: number;
	onMinMarginChange: (value: number) => void;
	onTargetMarginChange: (value: number) => void;
	formatCurrency: (value: number) => string;
}

export function MarginAnalysisReport({
	data,
	isLoading,
	minMarginPercent,
	targetMarginPercent,
	onMinMarginChange,
	onTargetMarginChange,
	formatCurrency,
}: MarginAnalysisReportProps) {
	return (
		<Card className="rounded-sharp">
			<CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
				<CardTitle>Analisis Margin &amp; Rekomendasi Harga</CardTitle>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="margin-min-pct">Batas Rendah (%)</Label>
						<Input
							id="margin-min-pct"
							type="number"
							inputMode="decimal"
							min={0}
							max={99}
							value={minMarginPercent}
							onChange={(e) =>
								onMinMarginChange(
									Math.min(99, Math.max(0, Number(e.target.value) || 0)),
								)
							}
							className="h-11 font-mono tabular-nums sm:w-32"
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="margin-target-pct">Target Margin (%)</Label>
						<Input
							id="margin-target-pct"
							type="number"
							inputMode="decimal"
							min={0}
							max={99}
							value={targetMarginPercent}
							onChange={(e) =>
								onTargetMarginChange(
									Math.min(99, Math.max(0, Number(e.target.value) || 0)),
								)
							}
							className="h-11 font-mono tabular-nums sm:w-32"
						/>
					</div>
				</div>
			</CardHeader>
			<CardContent>
				{isLoading ? (
					<div className="py-8 text-center text-sm text-muted-foreground">
						Memuat data...
					</div>
				) : data.length === 0 ? (
					<div className="py-8 text-center text-sm text-muted-foreground">
						Belum ada produk untuk dianalisis.
					</div>
				) : (
					<>
						<div className="space-y-3 md:hidden">
							{data.map((row) => (
								<div
									key={row.productId}
									className="rounded-sharp border bg-card p-3 space-y-2"
								>
									<div className="flex items-center justify-between gap-2">
										<div className="min-w-0">
											<div className="truncate font-medium">{row.name}</div>
											<div className="text-xs text-muted-foreground">
												{row.categoryName}
											</div>
										</div>
										{row.isLowMargin && (
											<Badge variant="outline">Margin rendah</Badge>
										)}
									</div>
									<div className="grid grid-cols-2 gap-2 text-sm">
										<div>
											<div className="text-xs text-muted-foreground">Harga</div>
											<div className="font-mono tabular-nums">
												{formatCurrency(row.price)}
											</div>
										</div>
										<div>
											<div className="text-xs text-muted-foreground">HPP</div>
											<div className="font-mono tabular-nums">
												{formatCurrency(row.costPrice)}
											</div>
										</div>
										<div>
											<div className="text-xs text-muted-foreground">
												Margin
											</div>
											<div className="font-mono tabular-nums">
												{row.marginPercent}%
											</div>
										</div>
										<div>
											<div className="text-xs text-muted-foreground">
												Saran Harga
											</div>
											<div className="font-mono tabular-nums">
												{formatCurrency(row.recommendedPrice)}
											</div>
										</div>
									</div>
								</div>
							))}
						</div>
						<div className="hidden overflow-x-auto md:block">
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>Produk</TableHead>
										<TableHead>Kategori</TableHead>
										<TableHead className="text-right">Harga</TableHead>
										<TableHead className="text-right">HPP</TableHead>
										<TableHead className="text-right">Laba Kotor</TableHead>
										<TableHead className="text-right">Margin</TableHead>
										<TableHead className="text-right">Saran Harga</TableHead>
										<TableHead>Status</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.map((row) => (
										<TableRow key={row.productId}>
											<TableCell className="font-medium">{row.name}</TableCell>
											<TableCell className="text-muted-foreground">
												{row.categoryName}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{formatCurrency(row.price)}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{formatCurrency(row.costPrice)}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{formatCurrency(row.grossProfit)}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{row.marginPercent}%
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{formatCurrency(row.recommendedPrice)}
											</TableCell>
											<TableCell>
												{row.isLowMargin ? (
													<Badge variant="outline">Margin rendah</Badge>
												) : (
													<span className="text-xs text-muted-foreground">
														Aman
													</span>
												)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
					</>
				)}
			</CardContent>
		</Card>
	);
}
