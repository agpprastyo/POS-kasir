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
import type { StockForecastRow } from "@/lib/api/query/reports";

interface StockForecastReportProps {
	data: StockForecastRow[];
	isLoading: boolean;
	windowDays: number;
	targetDays: number;
	onWindowDaysChange: (value: number) => void;
	onTargetDaysChange: (value: number) => void;
}

export function StockForecastReport({
	data,
	isLoading,
	windowDays,
	targetDays,
	onWindowDaysChange,
	onTargetDaysChange,
}: StockForecastReportProps) {
	return (
		<Card className="rounded-sharp">
			<CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
				<CardTitle>Prediksi Stok &amp; Dead Stock</CardTitle>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="forecast-window-days">Periode Tren (hari)</Label>
						<Input
							id="forecast-window-days"
							type="number"
							inputMode="numeric"
							min={1}
							max={365}
							value={windowDays}
							onChange={(e) =>
								onWindowDaysChange(Math.max(1, Number(e.target.value) || 1))
							}
							className="h-11 font-mono tabular-nums sm:w-32"
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="forecast-target-days">Target Cakupan (hari)</Label>
						<Input
							id="forecast-target-days"
							type="number"
							inputMode="numeric"
							min={1}
							max={365}
							value={targetDays}
							onChange={(e) =>
								onTargetDaysChange(Math.max(1, Number(e.target.value) || 1))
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
						Belum ada produk untuk dihitung.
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
										<span className="truncate font-medium">{row.name}</span>
										{row.isDeadStock && (
											<Badge variant="outline">Dead stock</Badge>
										)}
									</div>
									<div className="grid grid-cols-2 gap-2 text-sm">
										<div>
											<div className="text-xs text-muted-foreground">Stok</div>
											<div className="font-mono tabular-nums">{row.stock}</div>
										</div>
										<div>
											<div className="text-xs text-muted-foreground">
												Terjual ({windowDays}h)
											</div>
											<div className="font-mono tabular-nums">
												{row.soldQty}
											</div>
										</div>
										<div>
											<div className="text-xs text-muted-foreground">
												Sisa Hari
											</div>
											<div className="font-mono tabular-nums">
												{row.daysOfStockLeft === null
													? "-"
													: `${row.daysOfStockLeft} h`}
											</div>
										</div>
										<div>
											<div className="text-xs text-muted-foreground">
												Saran Restock
											</div>
											<div className="font-mono tabular-nums">
												{row.suggestedRestockQty}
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
										<TableHead className="text-right">Stok</TableHead>
										<TableHead className="text-right">
											Terjual ({windowDays}h)
										</TableHead>
										<TableHead className="text-right">Rata-rata/hari</TableHead>
										<TableHead className="text-right">Sisa Hari</TableHead>
										<TableHead className="text-right">Saran Restock</TableHead>
										<TableHead>Status</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.map((row) => (
										<TableRow key={row.productId}>
											<TableCell className="font-medium">{row.name}</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{row.stock}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{row.soldQty}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{row.dailySalesRate.toFixed(2)}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{row.daysOfStockLeft === null
													? "-"
													: `${row.daysOfStockLeft} h`}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{row.suggestedRestockQty}
											</TableCell>
											<TableCell>
												{row.isDeadStock ? (
													<Badge variant="outline">Dead stock</Badge>
												) : (
													<span className="text-xs text-muted-foreground">
														Aktif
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
