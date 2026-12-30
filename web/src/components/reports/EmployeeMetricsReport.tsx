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
import type { EmployeeMetricsRow } from "@/lib/api/query/reports";

interface EmployeeMetricsReportProps {
	data: EmployeeMetricsRow[];
	isLoading: boolean;
	commissionRate: number;
	salesTarget: number;
	onCommissionRateChange: (value: number) => void;
	onSalesTargetChange: (value: number) => void;
	formatCurrency: (value: number) => string;
}

const formatDuration = (minutes: number) => {
	const hours = Math.floor(minutes / 60);
	const rem = minutes % 60;
	if (hours === 0) return `${rem} m`;
	return `${hours} j ${rem} m`;
};

export function EmployeeMetricsReport({
	data,
	isLoading,
	commissionRate,
	salesTarget,
	onCommissionRateChange,
	onSalesTargetChange,
	formatCurrency,
}: EmployeeMetricsReportProps) {
	return (
		<Card className="rounded-sharp">
			<CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
				<CardTitle>Karyawan &amp; Komisi</CardTitle>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="emp-commission-rate">Komisi (%)</Label>
						<Input
							id="emp-commission-rate"
							type="number"
							inputMode="decimal"
							min={0}
							max={100}
							step="0.5"
							value={commissionRate}
							onChange={(e) =>
								onCommissionRateChange(Math.max(0, Number(e.target.value) || 0))
							}
							className="h-11 font-mono tabular-nums sm:w-32"
						/>
					</div>
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="emp-sales-target">Target Penjualan (Rp)</Label>
						<Input
							id="emp-sales-target"
							type="number"
							inputMode="numeric"
							min={0}
							value={salesTarget}
							onChange={(e) =>
								onSalesTargetChange(Math.max(0, Number(e.target.value) || 0))
							}
							className="h-11 font-mono tabular-nums sm:w-44"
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
						Belum ada data shift pada periode ini.
					</div>
				) : (
					<>
						<div className="space-y-3 md:hidden">
							{data.map((row) => (
								<div
									key={row.userId}
									className="rounded-sharp border bg-card p-3 space-y-2"
								>
									<div className="flex items-center justify-between gap-2">
										<span className="font-medium">{row.cashierName}</span>
										<span className="font-mono text-xs tabular-nums text-muted-foreground">
											{row.shiftCount} shift ·{" "}
											{formatDuration(row.totalMinutes)}
										</span>
									</div>
									<div className="grid grid-cols-2 gap-2 text-sm">
										<div>
											<div className="text-xs text-muted-foreground">
												Penjualan
											</div>
											<div className="font-mono tabular-nums">
												{formatCurrency(row.totalSales)}
											</div>
										</div>
										<div>
											<div className="text-xs text-muted-foreground">
												Komisi
											</div>
											<div className="font-mono tabular-nums">
												{formatCurrency(row.commission)}
											</div>
										</div>
										<div>
											<div className="text-xs text-muted-foreground">
												Transaksi
											</div>
											<div className="font-mono tabular-nums">
												{row.orderCount}
											</div>
										</div>
										<div>
											<div className="text-xs text-muted-foreground">
												Capaian Target
											</div>
											<div className="font-mono tabular-nums">
												{row.targetAchievement}%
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
										<TableHead>Karyawan</TableHead>
										<TableHead className="text-right">Shift</TableHead>
										<TableHead className="text-right">Durasi</TableHead>
										<TableHead className="text-right">Transaksi</TableHead>
										<TableHead className="text-right">Penjualan</TableHead>
										<TableHead className="text-right">Komisi</TableHead>
										<TableHead className="text-right">Target</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.map((row) => (
										<TableRow key={row.userId}>
											<TableCell className="font-medium">
												{row.cashierName}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{row.shiftCount}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{formatDuration(row.totalMinutes)}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{row.orderCount}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{formatCurrency(row.totalSales)}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{formatCurrency(row.commission)}
											</TableCell>
											<TableCell className="text-right font-mono tabular-nums">
												{row.targetAchievement}%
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
