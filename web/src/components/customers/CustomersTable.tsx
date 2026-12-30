import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import type { Customer } from "@/lib/api/query/customers";

interface CustomersTableProps {
	customers: Customer[];
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	t: any;
	renderActions: (customer: Customer) => React.ReactNode;
}

export function CustomersTable({
	customers,
	t,
	renderActions,
}: CustomersTableProps) {
	return (
		<>
			{/* Mobile card list (< md) */}
			<div className="flex flex-col gap-3 md:hidden">
				{customers.length === 0 ? (
					<div className="flex h-24 items-center justify-center border border-hairline bg-card px-4 text-center text-sm text-muted-foreground">
						{t("customers.table.empty", "No customers found.")}
					</div>
				) : (
					customers.map((customer) => (
						<div
							key={customer.id}
							className="flex flex-col gap-1.5 border border-hairline bg-card p-4"
						>
							<div className="flex items-center justify-between gap-2">
								<span className="min-w-0 truncate text-sm font-medium text-foreground">
									{customer.name}
								</span>
								<div className="shrink-0">{renderActions(customer)}</div>
							</div>
							<div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
								<span className="font-mono tabular-nums">
									{customer.phone || "-"}
								</span>
								{customer.email && (
									<span className="truncate">{customer.email}</span>
								)}
							</div>
							{customer.address && (
								<p className="line-clamp-2 text-xs text-muted-foreground">
									{customer.address}
								</p>
							)}
						</div>
					))
				)}
			</div>

			{/* Desktop table (>= md) */}
			<div className="hidden rounded-sharp border bg-card md:block">
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{t("customers.table.name", "Name")}</TableHead>
							<TableHead>{t("customers.table.phone", "Phone")}</TableHead>
							<TableHead>{t("customers.table.email", "Email")}</TableHead>
							<TableHead>{t("customers.table.address", "Address")}</TableHead>
							<TableHead className="text-right">
								{t("customers.table.actions", "Actions")}
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{customers.length === 0 ? (
							<TableRow>
								<TableCell colSpan={5} className="h-24 text-center">
									{t("customers.table.empty", "No customers found.")}
								</TableCell>
							</TableRow>
						) : (
							customers.map((customer) => (
								<TableRow key={customer.id}>
									<TableCell className="font-medium">{customer.name}</TableCell>
									<TableCell className="font-mono tabular-nums">
										{customer.phone || "-"}
									</TableCell>
									<TableCell>{customer.email || "-"}</TableCell>
									<TableCell>{customer.address || "-"}</TableCell>
									<TableCell className="text-right">
										{renderActions(customer)}
									</TableCell>
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			</div>
		</>
	);
}
