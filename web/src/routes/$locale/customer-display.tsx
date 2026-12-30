import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
	type CustomerDisplaySnapshot,
	createEmptyDisplaySnapshot,
	subscribeCustomerDisplay,
} from "@/lib/customer-display";
import { formatRupiah } from "@/lib/utils";

export const Route = createFileRoute("/$locale/customer-display")({
	component: CustomerDisplayPage,
});

function CustomerDisplayPage() {
	const [snapshot, setSnapshot] = useState<CustomerDisplaySnapshot>(() =>
		createEmptyDisplaySnapshot(),
	);

	useEffect(() => {
		return subscribeCustomerDisplay(setSnapshot);
	}, []);

	return (
		<main className="flex min-h-screen flex-col justify-between bg-background p-6 text-foreground md:p-10">
			<header className="flex items-center justify-between border-b border-hairline pb-4">
				<div>
					<h1 className="text-2xl font-bold tracking-tight">LokaKas</h1>
					<p className="text-sm text-muted-foreground">Layar Pelanggan</p>
				</div>
				<span className="rounded-sharp border border-hairline bg-card px-3 py-1 font-mono text-xs tabular-nums">
					{snapshot.status === "paid"
						? "Lunas"
						: snapshot.status === "active"
							? "Pesanan Aktif"
							: "Siap Melayani"}
				</span>
			</header>

			<section className="my-8 flex-1">
				{snapshot.items.length === 0 ? (
					<div className="flex h-full flex-col items-center justify-center rounded-sharp border border-hairline bg-card p-10 text-center">
						<p className="text-xl font-semibold">Selamat datang</p>
						<p className="mt-2 text-sm text-muted-foreground">
							Daftar pesanan Anda akan tampil di layar ini.
						</p>
					</div>
				) : (
					<div className="divide-y divide-hairline rounded-sharp border border-hairline bg-card">
						{snapshot.items.map((item) => (
							<div
								key={`${item.name}-${item.unitPrice}-${item.quantity}`}
								className="flex items-center justify-between gap-4 px-5 py-4"
							>
								<div className="min-w-0">
									<p className="truncate text-lg font-medium">{item.name}</p>
									<p className="font-mono text-sm tabular-nums text-muted-foreground">
										{item.quantity} × {formatRupiah(item.unitPrice)}
									</p>
								</div>
								<p className="font-mono text-lg font-semibold tabular-nums">
									{formatRupiah(item.lineTotal)}
								</p>
							</div>
						))}
					</div>
				)}
			</section>

			<footer className="rounded-sharp border border-hairline bg-card p-6">
				<div className="flex items-center justify-between text-sm text-muted-foreground">
					<span>Subtotal</span>
					<span className="font-mono tabular-nums">
						{formatRupiah(snapshot.subtotal)}
					</span>
				</div>
				{snapshot.discount > 0 && (
					<div className="mt-2 flex items-center justify-between text-sm text-muted-foreground">
						<span>Diskon</span>
						<span className="font-mono tabular-nums">
							-{formatRupiah(snapshot.discount)}
						</span>
					</div>
				)}
				<div className="mt-4 flex items-baseline justify-between border-t border-hairline pt-4">
					<span className="text-lg font-semibold">Total</span>
					<span className="font-mono text-3xl font-bold tabular-nums text-brand">
						{formatRupiah(snapshot.total)}
					</span>
				</div>
			</footer>
		</main>
	);
}
