import {
	ArrowUpRight,
	Check,
	Copy,
	Minus,
	Plus,
	Printer,
	Terminal,
} from "lucide-react";
import { useState } from "react";

const LIVE_DEMO_URL = "https://app-kasir.agprastyo.com";
const REPO_URL = "https://github.com/agpprastyo/POS-kasir";
const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${encodeURIComponent(`${REPO_URL}/tree/master/api`)}`;

type MenuItem = {
	id: string;
	name: string;
	price: number;
	sku: string;
};

const SAMPLE_MENU: MenuItem[] = [
	{ id: "kopi", name: "Kopi Susu Gula Aren", price: 18000, sku: "KOP-01" },
	{ id: "croissant", name: "Butter Croissant", price: 22000, sku: "PAS-04" },
	{ id: "teh", name: "Es Teh Leci", price: 14000, sku: "MIN-02" },
];

const SECONDARY_FEATURES = [
	{
		number: "03",
		title: "Katalog, SKU & Foto di R2",
		description:
			"Atur kategori, harga modal vs harga jual, dan simpan foto produk di Cloudflare R2 tanpa biaya egress.",
	},
	{
		number: "04",
		title: "Multi-Role Terpisah",
		description:
			"Hak akses terpisah untuk Admin, Manager, dan Cashier dengan sesi login di edge.",
	},
	{
		number: "05",
		title: "Laporan Omzet & Margin",
		description:
			"Rekap penjualan harian, laba kotor, produk terlaris, dan riwayat struk dari browser mana saja.",
	},
	{
		number: "06",
		title: "Berjalan di Edge Tanpa Cold Start",
		description:
			"API Hono di Cloudflare Workers merespons cepat meski koneksi toko tidak stabil.",
	},
];

const ARCHITECTURE_ROWS = [
	{
		component: "Hono",
		service: "Cloudflare Workers",
		role: "REST API, validasi request, dan middleware autentikasi di edge.",
	},
	{
		component: "SQLite Edge",
		service: "Cloudflare D1",
		role: "Penyimpanan relasional untuk produk, transaksi, user, dan laporan.",
	},
	{
		component: "Object Storage",
		service: "Cloudflare R2",
		role: "Penyimpanan foto produk dan aset struk dengan zero egress fee.",
	},
	{
		component: "Edge Cache",
		service: "Cloudflare KV",
		role: "Cache latensi rendah untuk konfigurasi toko dan session state.",
	},
	{
		component: "Real-Time State",
		service: "Durable Objects",
		role: "Koordinasi state real-time antar kasir dan konsistensi stok.",
	},
	{
		component: "Scheduled Jobs",
		service: "Cron Triggers",
		role: "Rekap tutup buku harian dan pembersihan data sementara otomatis.",
	},
	{
		component: "Hardware Bridge",
		service: "Web Bluetooth API",
		role: "Koneksi langsung browser ke printer thermal ESC/POS 58mm/80mm.",
	},
];

const DEMO_ACCOUNTS = [
	{
		role: "Admin",
		scope: "Full Access",
		email: "admin@example.com",
		password: "passwordrahasia",
		permissions:
			"Kelola user, pengaturan toko, produk, stok, transaksi, dan seluruh laporan.",
	},
	{
		role: "Manager",
		scope: "Operasional",
		email: "manager@example.com",
		password: "passwordrahasia",
		permissions:
			"Kelola inventaris produk, pantau stok masuk/keluar, dan lihat laporan penjualan.",
	},
	{
		role: "Cashier",
		scope: "Point of Sale",
		email: "cashier@example.com",
		password: "passwordrahasia",
		permissions:
			"Akses layar kasir, proses pembayaran pelanggan, dan cetak struk Bluetooth.",
	},
] as const;

const CLI_SETUP_SNIPPET = `git clone ${REPO_URL}.git
cd POS-kasir/api
npm install
npx wrangler d1 create pos-kasir-db
npx wrangler d1 migrations apply pos-kasir-db --remote
npx wrangler deploy`;

function formatRupiah(amount: number): string {
	return new Intl.NumberFormat("id-ID", {
		style: "currency",
		currency: "IDR",
		maximumFractionDigits: 0,
	}).format(amount);
}

function CopyButton({ value, label }: { value: string; label: string }) {
	const [copied, setCopied] = useState(false);

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			setCopied(true);
			setTimeout(() => setCopied(false), 1800);
		} catch {
			// Ignore if clipboard permission is unavailable
		}
	};

	return (
		<button
			type="button"
			onClick={handleCopy}
			aria-label={`Salin ${label}`}
			className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200/80 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-[background-color,border-color,transform] duration-150 ease-[var(--ease-out)] hover:border-zinc-300 hover:bg-zinc-50 active:scale-[0.98]"
		>
			{copied ? (
				<>
					<Check className="h-3.5 w-3.5 text-emerald-600" />
					<span className="text-emerald-700" aria-live="polite">
						Tersalin
					</span>
				</>
			) : (
				<>
					<Copy className="h-3.5 w-3.5 text-zinc-500" />
					<span>Salin</span>
				</>
			)}
		</button>
	);
}

export function App() {
	const [cart, setCart] = useState<Record<string, number>>({
		kopi: 2,
		croissant: 1,
		teh: 0,
	});
	const [printedAt, setPrintedAt] = useState<string | null>(null);
	const [activeRole, setActiveRole] =
		useState<(typeof DEMO_ACCOUNTS)[number]["role"]>("Admin");

	const updateQty = (id: string, delta: number) => {
		setCart((prev) => {
			const next = Math.max(0, (prev[id] ?? 0) + delta);
			return { ...prev, [id]: next };
		});
	};

	const activeItems = SAMPLE_MENU.filter((item) => (cart[item.id] ?? 0) > 0);
	const subtotal = activeItems.reduce(
		(sum, item) => sum + item.price * (cart[item.id] ?? 0),
		0,
	);
	const totalQty = activeItems.reduce(
		(sum, item) => sum + (cart[item.id] ?? 0),
		0,
	);

	const selectedAccount =
		DEMO_ACCOUNTS.find((account) => account.role === activeRole) ??
		DEMO_ACCOUNTS[0];

	const handleTestPrint = () => {
		const now = new Date();
		const formatted = now.toLocaleTimeString("id-ID", {
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
		});
		setPrintedAt(formatted);
	};

	return (
		<div className="min-h-screen bg-[#FAF9F6] text-zinc-900 antialiased selection:bg-orange-600/15 selection:text-orange-900">
			{/* Header */}
			<header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-[#FAF9F6]/90 backdrop-blur-md">
				<div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
					<a
						href="#top"
						className="flex items-center gap-2 text-sm font-semibold tracking-tight text-zinc-900"
					>
						<span className="inline-block h-2 w-2 rounded-full bg-orange-600" />
						<span>POS Kasir</span>
					</a>

					<nav
						aria-label="Navigasi utama"
						className="hidden items-center gap-6 text-sm text-zinc-600 md:flex"
					>
						<a href="#fitur" className="transition-colors hover:text-zinc-900">
							Fitur
						</a>
						<a
							href="#arsitektur"
							className="transition-colors hover:text-zinc-900"
						>
							Arsitektur
						</a>
						<a href="#demo" className="transition-colors hover:text-zinc-900">
							Live Demo
						</a>
						<a href="#setup" className="transition-colors hover:text-zinc-900">
							Deploy
						</a>
					</nav>

					<div className="flex items-center gap-2.5">
						<a
							href={REPO_URL}
							target="_blank"
							rel="noreferrer"
							className="hidden rounded-md border border-zinc-200/80 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 sm:inline-flex"
						>
							GitHub
						</a>
						<a
							href={LIVE_DEMO_URL}
							target="_blank"
							rel="noreferrer"
							className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800"
						>
							<span>Buka Demo</span>
							<ArrowUpRight className="h-3.5 w-3.5" />
						</a>
					</div>
				</div>
			</header>

			<main id="top">
				{/* Hero */}
				<section className="border-b border-zinc-200/80 py-16 sm:py-24">
					<div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
						<div className="lg:col-span-7">
							<h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-5xl sm:leading-[1.1]">
								Sistem kasir ringan dengan cetak struk Bluetooth langsung dari
								browser.
							</h1>
							<p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-600 sm:text-lg">
								Dibangun di atas Cloudflare Workers, D1, dan R2. Tanpa aplikasi
								desktop tambahan, tanpa biaya langganan per perangkat, dan siap
								dipakai di Chrome atau Edge.
							</p>

							<div className="mt-8 flex flex-wrap items-center gap-3">
								<a
									href={LIVE_DEMO_URL}
									target="_blank"
									rel="noreferrer"
									className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-orange-700"
								>
									<span>Coba Live Demo</span>
									<ArrowUpRight className="h-4 w-4" />
								</a>
								<a
									href={DEPLOY_URL}
									target="_blank"
									rel="noreferrer"
									className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200/80 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-50"
								>
									<span>Deploy ke Cloudflare</span>
								</a>
							</div>

							{/* Interactive Quick-Add Controls */}
							<div className="mt-10 border-t border-zinc-200/80 pt-6">
								<p className="text-xs font-medium text-zinc-500">
									Klik item untuk uji pembaruan struk thermal secara langsung:
								</p>
								<div className="mt-3 flex flex-wrap gap-2">
									{SAMPLE_MENU.map((item) => {
										const qty = cart[item.id] ?? 0;
										return (
											<div
												key={item.id}
												className="inline-flex items-center gap-2 rounded-md border border-zinc-200/80 bg-white px-2.5 py-1.5 text-xs"
											>
												<button
													type="button"
													onClick={() => updateQty(item.id, 1)}
													className="cursor-pointer font-medium text-zinc-800 hover:text-orange-600"
												>
													+ {item.name}
												</button>
												<span className="font-mono text-zinc-400">({qty})</span>
												{qty > 0 && (
													<button
														type="button"
														onClick={() => updateQty(item.id, -1)}
														aria-label={`Kurangi ${item.name}`}
														className="cursor-pointer rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
													>
														<Minus className="h-3 w-3" />
													</button>
												)}
											</div>
										);
									})}
								</div>
							</div>
						</div>

						{/* Right Column: Realistic 58mm Thermal Receipt Preview */}
						<div className="lg:col-span-5">
							<div className="mx-auto max-w-[300px] border border-zinc-200/80 bg-white p-5 font-mono text-xs text-zinc-800 shadow-sm">
								<div className="border-b border-dashed border-zinc-300 pb-3 text-center">
									<p className="text-sm font-semibold tracking-tight text-zinc-900">
										KOPI & ROTI NUSANTARA
									</p>
									<p className="mt-0.5 text-[11px] text-zinc-500">
										Jl. Kemang Raya No. 18, Jakarta
									</p>
									<p className="mt-1 text-[11px] text-zinc-500">
										{printedAt
											? `Cetak: ${printedAt}`
											: "No: #TRX-0428 • 14:20"}
									</p>
								</div>

								<div className="space-y-2 border-b border-dashed border-zinc-300 py-3">
									{activeItems.length === 0 ? (
										<p className="py-3 text-center text-[11px] text-zinc-400">
											Belum ada item dipilih
										</p>
									) : (
										activeItems.map((item) => {
											const qty = cart[item.id] ?? 0;
											return (
												<div key={item.id} className="space-y-0.5">
													<div className="flex items-center justify-between gap-2">
														<span className="truncate font-medium text-zinc-900">
															{item.name}
														</span>
														<div className="flex items-center gap-1">
															<button
																type="button"
																onClick={() => updateQty(item.id, -1)}
																aria-label={`Kurangi ${item.name}`}
																className="cursor-pointer rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
															>
																<Minus className="h-2.5 w-2.5" />
															</button>
															<button
																type="button"
																onClick={() => updateQty(item.id, 1)}
																aria-label={`Tambah ${item.name}`}
																className="cursor-pointer rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
															>
																<Plus className="h-2.5 w-2.5" />
															</button>
														</div>
													</div>
													<div className="flex justify-between text-[11px] text-zinc-500">
														<span>
															{qty} x {formatRupiah(item.price)}
														</span>
														<span className="text-zinc-800">
															{formatRupiah(item.price * qty)}
														</span>
													</div>
												</div>
											);
										})
									)}
								</div>

								<div className="space-y-1 border-b border-dashed border-zinc-300 py-3">
									<div className="flex justify-between text-[11px] text-zinc-500">
										<span>Total Item</span>
										<span>{totalQty} pcs</span>
									</div>
									<div className="flex justify-between text-sm font-semibold text-zinc-900">
										<span>TOTAL</span>
										<span>{formatRupiah(subtotal)}</span>
									</div>
								</div>

								<div className="pt-3 text-center">
									<button
										type="button"
										onClick={handleTestPrint}
										disabled={totalQty === 0}
										className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded border border-zinc-200/80 bg-[#FAF9F6] px-3 py-2 text-[11px] font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
									>
										<Printer className="h-3.5 w-3.5 text-orange-600" />
										<span>
											{printedAt
												? `Test Print Terkirim (${printedAt})`
												: "Test Print 58mm ESC/POS"}
										</span>
									</button>
								</div>
							</div>
						</div>
					</div>
				</section>

				{/* Fitur: Asymmetric Bento + 2-Column Editorial List */}
				<section
					id="fitur"
					className="border-b border-zinc-200/80 py-20 sm:py-24"
				>
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<div className="max-w-2xl">
							<h2 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
								Fitur inti untuk operasional kasir harian
							</h2>
							<p className="mt-3 text-base text-zinc-600">
								Fokus pada kecepatan transaksi, cetak struk langsung, dan
								sinkronisasi stok yang konsisten.
							</p>
						</div>

						{/* Featured 2-column asymmetric highlight */}
						<div className="mt-12 grid gap-6 lg:grid-cols-12">
							<div className="flex flex-col justify-between rounded-lg border border-zinc-200/80 bg-white p-6 sm:p-8 lg:col-span-7">
								<div>
									<span className="font-mono text-xs font-medium text-orange-600">
										01 / HARDWARE
									</span>
									<h3 className="mt-3 text-xl font-semibold tracking-tight text-zinc-900">
										Cetak Struk Web Bluetooth (ESC/POS)
									</h3>
									<p className="mt-2.5 text-sm leading-relaxed text-zinc-600">
										Sambungkan printer thermal 58mm atau 80mm langsung dari
										Chrome atau Edge menggunakan Web Bluetooth API. Tidak perlu
										driver tambahan, bridge desktop, atau aplikasi pihak ketiga.
									</p>
								</div>
								<div className="mt-6 flex flex-wrap gap-2 border-t border-zinc-200/80 pt-4 font-mono text-xs text-zinc-600">
									<span className="rounded bg-[#FAF9F6] px-2.5 py-1">
										ESC/POS 58mm & 80mm
									</span>
									<span className="rounded bg-[#FAF9F6] px-2.5 py-1">
										Chrome / Edge
									</span>
									<span className="rounded bg-[#FAF9F6] px-2.5 py-1">
										Zero Native Bridge
									</span>
								</div>
							</div>

							<div className="flex flex-col justify-between rounded-lg border border-zinc-200/80 bg-white p-6 sm:p-8 lg:col-span-5">
								<div>
									<span className="font-mono text-xs font-medium text-orange-600">
										02 / POINT OF SALE
									</span>
									<h3 className="mt-3 text-xl font-semibold tracking-tight text-zinc-900">
										Layar Kasir & Stok Real-Time
									</h3>
									<p className="mt-2.5 text-sm leading-relaxed text-zinc-600">
										Pencarian produk instan, keranjang interaktif, diskon per
										item atau nota, hitung kembalian otomatis, dan pemotongan
										stok yang terkoordinasi oleh Durable Objects.
									</p>
								</div>
								<div className="mt-6 flex flex-wrap gap-2 border-t border-zinc-200/80 pt-4 font-mono text-xs text-zinc-600">
									<span className="rounded bg-[#FAF9F6] px-2.5 py-1">
										Durable Objects
									</span>
									<span className="rounded bg-[#FAF9F6] px-2.5 py-1">
										Multi-Kasir
									</span>
								</div>
							</div>
						</div>

						{/* Secondary 2-column editorial list with thin border-t */}
						<div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
							{SECONDARY_FEATURES.map((feature) => (
								<div
									key={feature.number}
									className="border-t border-zinc-200/80 pt-5"
								>
									<div className="flex items-baseline gap-3">
										<span className="font-mono text-xs text-zinc-400">
											{feature.number}
										</span>
										<h3 className="text-base font-semibold tracking-tight text-zinc-900">
											{feature.title}
										</h3>
									</div>
									<p className="mt-2 pl-7 text-sm leading-relaxed text-zinc-600">
										{feature.description}
									</p>
								</div>
							))}
						</div>
					</div>
				</section>

				{/* Arsitektur: Dense Technical Spec Table */}
				<section
					id="arsitektur"
					className="border-b border-zinc-200/80 py-20 sm:py-24"
				>
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<div className="max-w-2xl">
							<h2 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
								Spesifikasi arsitektur serverless
							</h2>
							<p className="mt-3 text-base text-zinc-600">
								Seluruh backend berjalan di ekosistem Cloudflare tanpa server
								yang perlu dirawat manual.
							</p>
						</div>

						<div className="mt-10 overflow-x-auto rounded-lg border border-zinc-200/80 bg-white">
							<table className="w-full border-collapse text-left text-sm">
								<thead>
									<tr className="border-b border-zinc-200/80 bg-[#FAF9F6] text-xs font-medium text-zinc-500">
										<th className="px-4 py-3 sm:px-6">Komponen</th>
										<th className="px-4 py-3 sm:px-6">Layanan</th>
										<th className="px-4 py-3 sm:px-6">Peran di Sistem</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-zinc-200/80">
									{ARCHITECTURE_ROWS.map((row) => (
										<tr
											key={row.component}
											className="transition-colors hover:bg-[#FAF9F6]/60"
										>
											<td className="whitespace-nowrap px-4 py-3 font-medium text-zinc-900 sm:px-6">
												{row.component}
											</td>
											<td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-orange-600 sm:px-6">
												{row.service}
											</td>
											<td className="px-4 py-3 text-zinc-600 sm:px-6">
												{row.role}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</div>
				</section>

				{/* Live Demo: Interactive Role Switcher */}
				<section
					id="demo"
					className="border-b border-zinc-200/80 py-20 sm:py-24"
				>
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<div className="grid gap-10 lg:grid-cols-12 lg:items-start">
							<div className="lg:col-span-5">
								<h2 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
									Uji langsung sesuai peran
								</h2>
								<p className="mt-3 text-base text-zinc-600">
									Pilih akun demo di samping, salin kredensial dengan satu klik,
									lalu masuk ke aplikasi demo.
								</p>
								<a
									href={LIVE_DEMO_URL}
									target="_blank"
									rel="noreferrer"
									className="mt-6 inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
								>
									<span>Buka Aplikasi Demo</span>
									<ArrowUpRight className="h-4 w-4" />
								</a>
							</div>

							<div className="rounded-lg border border-zinc-200/80 bg-white p-5 sm:p-6 lg:col-span-7">
								<div
									role="tablist"
									aria-label="Pilih peran akun demo"
									className="inline-flex rounded-md border border-zinc-200/80 bg-[#FAF9F6] p-1"
								>
									{DEMO_ACCOUNTS.map((account) => {
										const isActive = account.role === selectedAccount.role;
										return (
											<button
												key={account.role}
												type="button"
												role="tab"
												aria-selected={isActive}
												onClick={() => setActiveRole(account.role)}
												className={`cursor-pointer rounded px-3.5 py-1.5 text-xs font-medium transition-colors ${
													isActive
														? "bg-white text-zinc-900 shadow-2xs"
														: "text-zinc-600 hover:text-zinc-900"
												}`}
											>
												{account.role}
											</button>
										);
									})}
								</div>

								<div className="mt-5 space-y-4">
									<div className="flex items-center justify-between border-b border-zinc-200/80 pb-3">
										<span className="text-sm font-semibold text-zinc-900">
											{selectedAccount.role}
										</span>
										<span className="font-mono text-xs text-orange-600">
											{selectedAccount.scope}
										</span>
									</div>

									<p className="text-sm text-zinc-600">
										{selectedAccount.permissions}
									</p>

									<div className="grid gap-3 sm:grid-cols-2">
										<div className="flex items-center justify-between rounded-md border border-zinc-200/80 bg-[#FAF9F6] px-3 py-2">
											<div className="min-w-0">
												<span className="block text-[11px] text-zinc-500">
													Email
												</span>
												<code className="block truncate font-mono text-xs text-zinc-900">
													{selectedAccount.email}
												</code>
											</div>
											<CopyButton
												value={selectedAccount.email}
												label={`email ${selectedAccount.role}`}
											/>
										</div>

										<div className="flex items-center justify-between rounded-md border border-zinc-200/80 bg-[#FAF9F6] px-3 py-2">
											<div className="min-w-0">
												<span className="block text-[11px] text-zinc-500">
													Password
												</span>
												<code className="block truncate font-mono text-xs text-zinc-900">
													{selectedAccount.password}
												</code>
											</div>
											<CopyButton
												value={selectedAccount.password}
												label={`password ${selectedAccount.role}`}
											/>
										</div>
									</div>
								</div>
							</div>
						</div>
					</div>
				</section>

				{/* Setup / Deploy: CLI Block + Deploy to Cloudflare */}
				<section id="setup" className="py-20 sm:py-24">
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<div className="grid gap-10 lg:grid-cols-12 lg:items-start">
							<div className="lg:col-span-5">
								<h2 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
									Self-host di akun Cloudflare Anda
								</h2>
								<p className="mt-3 text-sm leading-relaxed text-zinc-600 sm:text-base">
									Cocok untuk developer atau pemilik usaha yang dibantu tim
									teknis. Clone repositori, buat resource D1/R2/KV, lalu deploy
									Worker dalam beberapa menit.
								</p>
								<div className="mt-6 flex flex-wrap items-center gap-3">
									<a
										href={DEPLOY_URL}
										target="_blank"
										rel="noreferrer"
										className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-orange-700"
									>
										<span>Deploy to Cloudflare</span>
										<ArrowUpRight className="h-4 w-4" />
									</a>
									<a
										href={REPO_URL}
										target="_blank"
										rel="noreferrer"
										className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200/80 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-50"
									>
										<span>Lihat Repositori</span>
									</a>
								</div>
							</div>

							<div className="overflow-hidden rounded-lg border border-zinc-200/80 bg-zinc-900 text-zinc-100 lg:col-span-7">
								<div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2.5">
									<div className="flex items-center gap-2 text-xs text-zinc-400">
										<Terminal className="h-3.5 w-3.5 text-orange-500" />
										<span className="font-mono">wrangler-setup.sh</span>
									</div>
									<CopyButton
										value={CLI_SETUP_SNIPPET}
										label="perintah setup CLI"
									/>
								</div>
								<pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-zinc-200 sm:p-5">
									<code>{CLI_SETUP_SNIPPET}</code>
								</pre>
							</div>
						</div>
					</div>
				</section>
			</main>

			<footer className="border-t border-zinc-200/80 py-8">
				<div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-xs text-zinc-500 sm:flex-row sm:items-center sm:px-6">
					<p>POS Kasir — Open-source point of sale di Cloudflare Workers.</p>
					<div className="flex items-center gap-5">
						<a
							href={LIVE_DEMO_URL}
							target="_blank"
							rel="noreferrer"
							className="hover:text-zinc-900"
						>
							Live Demo
						</a>
						<a
							href={REPO_URL}
							target="_blank"
							rel="noreferrer"
							className="hover:text-zinc-900"
						>
							GitHub
						</a>
					</div>
				</div>
			</footer>
		</div>
	);
}

export default App;
