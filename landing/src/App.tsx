import {
	ArrowRight,
	Bluetooth,
	Check,
	Clock,
	Cloud,
	Copy,
	Database,
	ExternalLink,
	Flame,
	HardDrive,
	Layers,
	Minus,
	Plus,
	Printer,
	Receipt,
	Rocket,
	ShoppingBag,
	Store,
	TrendingUp,
	Users,
	Zap,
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

const FEATURES = [
	{
		icon: ShoppingBag,
		title: "Layar Kasir Cepat",
		description:
			"Pencarian produk instan, keranjang interaktif, diskon per item atau nota, serta hitung kembalian otomatis.",
	},
	{
		icon: Printer,
		title: "Cetak Struk Web Bluetooth",
		description:
			"Sambungkan printer thermal ESC/POS 58mm/80mm langsung dari Chrome atau Edge tanpa install aplikasi tambahan.",
	},
	{
		icon: Store,
		title: "Produk, SKU & Foto di R2",
		description:
			"Atur kategori, harga modal vs harga jual, stok real-time, dan simpan foto produk langsung di Cloudflare R2.",
	},
	{
		icon: Users,
		title: "Multi-Role Terpisah",
		description:
			"Hak akses jelas untuk Admin, Manager, dan Cashier dengan sesi login aman di edge.",
	},
	{
		icon: TrendingUp,
		title: "Laporan Omzet & Margin",
		description:
			"Pantau penjualan harian, laba kotor, produk paling laku, dan riwayat struk dari perangkat apa saja.",
	},
	{
		icon: Zap,
		title: "Tanpa Cold Start",
		description:
			"Berjalan di Cloudflare Workers sehingga respons API tetap sigap meski koneksi internet toko kurang stabil.",
	},
];

const ARCHITECTURE_STACK = [
	{
		icon: Flame,
		name: "Hono",
		role: "API & Routing",
		detail:
			"Web framework ringan untuk REST API, validasi request, dan middleware autentikasi di edge.",
	},
	{
		icon: Database,
		name: "Cloudflare D1",
		role: "Serverless SQLite",
		detail:
			"Database relasional SQLite di edge untuk menyimpan produk, transaksi, user, dan laporan.",
	},
	{
		icon: HardDrive,
		name: "Cloudflare R2",
		role: "Object Storage",
		detail:
			"Penyimpanan foto produk dan aset struk dengan biaya egress nol (zero egress fee).",
	},
	{
		icon: Layers,
		name: "Cloudflare KV",
		role: "Edge Cache",
		detail:
			"Key-value store latensi rendah untuk cache konfigurasi toko dan session state.",
	},
	{
		icon: Cloud,
		name: "Durable Objects",
		role: "Real-Time State",
		detail:
			"Koordinasi state real-time antar kasir dan sinkronisasi stok agar tetap konsisten.",
	},
	{
		icon: Clock,
		name: "Cron Triggers",
		role: "Scheduled Jobs",
		detail:
			"Penjadwalan otomatis untuk rekap tutup buku harian dan pembersihan data sementara.",
	},
	{
		icon: Bluetooth,
		name: "Web Bluetooth API",
		role: "Hardware Bridge",
		detail:
			"Komunikasi langsung dari browser ke printer thermal Bluetooth untuk cetak struk instan.",
	},
];

const DEMO_ACCOUNTS = [
	{
		role: "Admin",
		badge: "Full Access",
		email: "admin@example.com",
		password: "passwordrahasia",
		permissions:
			"Kelola user, pengaturan toko, produk, stok, transaksi, dan seluruh laporan.",
	},
	{
		role: "Manager",
		badge: "Operasional",
		email: "manager@example.com",
		password: "passwordrahasia",
		permissions:
			"Kelola inventaris produk, pantau stok masuk/keluar, dan lihat laporan penjualan.",
	},
	{
		role: "Cashier",
		badge: "Point of Sale",
		email: "cashier@example.com",
		password: "passwordrahasia",
		permissions:
			"Akses layar kasir, proses pembayaran pelanggan, dan cetak struk Bluetooth.",
	},
];

const SETUP_STEPS = [
	{
		step: "01",
		title: "Deploy ke Cloudflare",
		description:
			'Klik tombol "Deploy to Cloudflare" untuk meng-clone repo ke GitHub Anda dan men-deploy Worker otomatis.',
	},
	{
		step: "02",
		title: "Siapkan D1, R2 & KV",
		description:
			"Buat database D1, bucket R2, dan namespace KV lewat dashboard Cloudflare atau Wrangler, lalu sesuaikan wrangler.jsonc.",
	},
	{
		step: "03",
		title: "Migrasi & Seed Awal",
		description:
			"Jalankan skrip migrasi D1 untuk membuat tabel produk, transaksi, dan akun awal toko UMKM Anda.",
	},
	{
		step: "04",
		title: "Pairing Printer & Jualan",
		description:
			"Buka aplikasi di Chrome/Edge, sambungkan printer thermal via Web Bluetooth, dan kasir siap beroperasi.",
	},
];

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
			className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 shadow-2xs transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out)] hover:border-zinc-300 hover:bg-zinc-50 active:scale-[0.97]"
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

function InteractivePosPreview() {
	const [cart, setCart] = useState<Record<string, number>>({
		kopi: 2,
		croissant: 1,
	});
	const [printed, setPrinted] = useState(false);

	const updateQty = (id: string, delta: number) => {
		setCart((prev) => {
			const next = Math.max(0, (prev[id] ?? 0) + delta);
			if (next === 0) {
				const { [id]: _, ...rest } = prev;
				return rest;
			}
			return { ...prev, [id]: next };
		});
		setPrinted(false);
	};

	const total = SAMPLE_MENU.reduce(
		(sum, item) => sum + item.price * (cart[item.id] ?? 0),
		0,
	);
	const itemCount = Object.values(cart).reduce((sum, qty) => sum + qty, 0);

	return (
		<div className="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-sm">
			<div className="flex items-center justify-between border-b border-zinc-100 pb-3.5">
				<div className="flex items-center gap-2">
					<span className="h-2 w-2 rounded-full bg-emerald-500" />
					<span className="text-xs font-semibold tracking-wide text-zinc-800 uppercase">
						Simulasi Kasir
					</span>
				</div>
				<span className="font-mono text-xs text-zinc-400">#TRX-0412</span>
			</div>

			<div className="mt-4 space-y-2.5">
				{SAMPLE_MENU.map((item) => {
					const qty = cart[item.id] ?? 0;
					return (
						<div
							key={item.id}
							className="flex items-center justify-between rounded-xl border border-zinc-100 bg-zinc-50/70 px-3.5 py-2.5"
						>
							<div className="min-w-0">
								<p className="truncate text-sm font-semibold text-zinc-900">
									{item.name}
								</p>
								<p className="font-mono text-xs text-zinc-500 tabular-nums">
									{item.sku} · {formatRupiah(item.price)}
								</p>
							</div>
							<div className="flex items-center gap-1.5">
								<button
									type="button"
									onClick={() => updateQty(item.id, -1)}
									disabled={qty === 0}
									aria-label={`Kurangi ${item.name}`}
									className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition-[transform,background-color] duration-150 ease-[var(--ease-out)] hover:bg-zinc-100 active:scale-[0.94] disabled:cursor-not-allowed disabled:opacity-40"
								>
									<Minus className="h-3.5 w-3.5" />
								</button>
								<span className="w-6 text-center font-mono text-xs font-semibold text-zinc-900 tabular-nums">
									{qty}
								</span>
								<button
									type="button"
									onClick={() => updateQty(item.id, 1)}
									aria-label={`Tambah ${item.name}`}
									className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition-[transform,background-color] duration-150 ease-[var(--ease-out)] hover:bg-zinc-100 active:scale-[0.94]"
								>
									<Plus className="h-3.5 w-3.5" />
								</button>
							</div>
						</div>
					);
				})}
			</div>

			<div className="mt-4 border-t border-dashed border-zinc-200 pt-4">
				<div className="flex items-baseline justify-between">
					<span className="text-xs font-medium text-zinc-500">
						Total ({itemCount} item)
					</span>
					<span className="font-mono text-xl font-bold text-zinc-900 tabular-nums">
						{formatRupiah(total)}
					</span>
				</div>

				<button
					type="button"
					onClick={() => setPrinted(true)}
					disabled={itemCount === 0}
					className="mt-3.5 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out)] hover:bg-zinc-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
				>
					{printed ? (
						<>
							<Check className="h-3.5 w-3.5 text-emerald-400" />
							<span>Struk Terkirim ke Printer Thermal</span>
						</>
					) : (
						<>
							<Receipt className="h-3.5 w-3.5" />
							<span>Simulasi Cetak Struk (Web Bluetooth)</span>
						</>
					)}
				</button>
			</div>
		</div>
	);
}

export default function App() {
	return (
		<div className="min-h-screen bg-[#FAF9F6] text-zinc-900">
			{/* Header */}
			<header className="sticky top-0 z-50 border-b border-zinc-200/80 bg-[#FAF9F6]/90 backdrop-blur-md">
				<div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
					<a
						href="#top"
						className="flex items-center gap-2.5 font-bold tracking-tight text-zinc-900"
					>
						<span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white">
							<Store className="h-4 w-4" />
						</span>
						<span className="text-base">POS Kasir</span>
					</a>

					<nav className="hidden items-center gap-7 text-sm font-medium text-zinc-600 md:flex">
						<a
							href="#fitur"
							className="transition-colors duration-150 hover:text-zinc-900"
						>
							Fitur
						</a>
						<a
							href="#arsitektur"
							className="transition-colors duration-150 hover:text-zinc-900"
						>
							Arsitektur
						</a>
						<a
							href="#demo"
							className="transition-colors duration-150 hover:text-zinc-900"
						>
							Live Demo
						</a>
						<a
							href="#setup"
							className="transition-colors duration-150 hover:text-zinc-900"
						>
							Setup UMKM
						</a>
					</nav>

					<a
						href={LIVE_DEMO_URL}
						target="_blank"
						rel="noreferrer"
						className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out)] hover:bg-zinc-800 active:scale-[0.97]"
					>
						<span>Live Demo</span>
						<ExternalLink className="h-3.5 w-3.5" />
					</a>
				</div>
			</header>

			<main id="top">
				{/* Hero */}
				<section className="border-b border-zinc-200/80 py-14 sm:py-20">
					<div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12">
						<div className="lg:col-span-7">
							<div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-700">
								<span className="h-1.5 w-1.5 rounded-full bg-orange-600" />
								<span>Open-Source POS · Cloudflare Workers</span>
							</div>

							<h1 className="mt-5 text-4xl font-extrabold tracking-tight text-zinc-900 sm:text-5xl">
								Kasir ringan untuk UMKM, berjalan penuh di Cloudflare Edge.
							</h1>

							<p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-600 sm:text-lg">
								Catat transaksi, kelola stok, dan cetak struk thermal lewat{" "}
								<span className="font-semibold text-zinc-900">
									Web Bluetooth
								</span>{" "}
								langsung dari browser. Dibangun di atas{" "}
								<span className="font-semibold text-zinc-900">
									Hono, D1, R2, KV, dan Durable Objects
								</span>{" "}
								tanpa sewa VPS bulanan.
							</p>

							<div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
								<a
									href={LIVE_DEMO_URL}
									target="_blank"
									rel="noreferrer"
									className="inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out)] hover:bg-zinc-800 active:scale-[0.97]"
								>
									<span>Coba Live Demo</span>
									<ArrowRight className="h-4 w-4" />
								</a>

								<a
									href={DEPLOY_URL}
									target="_blank"
									rel="noreferrer"
									className="inline-flex items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-5 py-3 text-sm font-semibold text-orange-800 transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out)] hover:border-orange-300 hover:bg-orange-100 active:scale-[0.97]"
								>
									<Rocket className="h-4 w-4 text-orange-600" />
									<span>Deploy to Cloudflare</span>
								</a>
							</div>

							<p className="mt-4 text-xs text-zinc-500">
								Showcase:{" "}
								<span className="font-mono text-zinc-700">
									kasir.agprastyo.com
								</span>{" "}
								· Live app:{" "}
								<a
									href={LIVE_DEMO_URL}
									target="_blank"
									rel="noreferrer"
									className="font-mono text-zinc-900 underline decoration-zinc-300 underline-offset-4 hover:decoration-zinc-900"
								>
									app-kasir.agprastyo.com
								</a>
							</p>
						</div>

						<div className="lg:col-span-5">
							<InteractivePosPreview />
						</div>
					</div>
				</section>

				{/* Fitur */}
				<section
					id="fitur"
					className="border-b border-zinc-200/80 py-16 sm:py-20"
				>
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<div className="max-w-2xl">
							<p className="font-mono text-xs font-semibold tracking-wider text-orange-600 uppercase">
								Fitur Utama
							</p>
							<h2 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
								Dibuat untuk alur kerja kasir harian
							</h2>
							<p className="mt-2.5 text-sm leading-relaxed text-zinc-600 sm:text-base">
								Fokus pada kecepatan input transaksi, kejelasan hak akses, dan
								dukungan hardware printer thermal tanpa driver rumit.
							</p>
						</div>

						<div className="mt-10 grid gap-x-10 gap-y-8 border-t border-zinc-200 pt-10 sm:grid-cols-2 lg:grid-cols-3">
							{FEATURES.map((feature) => {
								const Icon = feature.icon;
								return (
									<div key={feature.title} className="flex gap-3.5">
										<div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-800">
											<Icon className="h-4 w-4" />
										</div>
										<div>
											<h3 className="text-sm font-bold text-zinc-900">
												{feature.title}
											</h3>
											<p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
												{feature.description}
											</p>
										</div>
									</div>
								);
							})}
						</div>
					</div>
				</section>

				{/* Arsitektur Cloudflare */}
				<section
					id="arsitektur"
					className="border-b border-zinc-200/80 bg-white py-16 sm:py-20"
				>
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<div className="max-w-2xl">
							<p className="font-mono text-xs font-semibold tracking-wider text-orange-600 uppercase">
								Arsitektur Edge
							</p>
							<h2 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
								Stack Cloudflare Workers & Web APIs
							</h2>
							<p className="mt-2.5 text-sm leading-relaxed text-zinc-600 sm:text-base">
								Seluruh backend dan storage berjalan serverless di jaringan edge
								Cloudflare, hemat biaya untuk skala UMKM.
							</p>
						</div>

						<div className="mt-10 divide-y divide-zinc-200 rounded-2xl border border-zinc-200 bg-[#FAF9F6]">
							{ARCHITECTURE_STACK.map((item) => {
								const Icon = item.icon;
								return (
									<div
										key={item.name}
										className="grid gap-3 px-5 py-4 sm:grid-cols-12 sm:items-center sm:gap-4"
									>
										<div className="flex items-center gap-3 sm:col-span-4">
											<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-800">
												<Icon className="h-4 w-4" />
											</span>
											<div>
												<p className="text-sm font-bold text-zinc-900">
													{item.name}
												</p>
												<p className="font-mono text-[11px] text-zinc-500">
													{item.role}
												</p>
											</div>
										</div>
										<p className="text-sm leading-relaxed text-zinc-600 sm:col-span-8">
											{item.detail}
										</p>
									</div>
								);
							})}
						</div>
					</div>
				</section>

				{/* Live Demo & Akun Demo */}
				<section
					id="demo"
					className="border-b border-zinc-200/80 py-16 sm:py-20"
				>
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
							<div className="max-w-2xl">
								<p className="font-mono text-xs font-semibold tracking-wider text-orange-600 uppercase">
									Live Demo
								</p>
								<h2 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
									Uji langsung dengan akun demo
								</h2>
								<p className="mt-2.5 text-sm leading-relaxed text-zinc-600 sm:text-base">
									Buka{" "}
									<a
										href={LIVE_DEMO_URL}
										target="_blank"
										rel="noreferrer"
										className="font-mono text-zinc-900 underline decoration-zinc-300 underline-offset-4 hover:decoration-zinc-900"
									>
										app-kasir.agprastyo.com
									</a>{" "}
									dan salin kredensial peran di bawah untuk mencoba alur kasir
									hingga manajemen stok.
								</p>
							</div>

							<a
								href={LIVE_DEMO_URL}
								target="_blank"
								rel="noreferrer"
								className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out)] hover:bg-zinc-800 active:scale-[0.97] md:self-auto"
							>
								<span>Buka Aplikasi Demo</span>
								<ExternalLink className="h-4 w-4" />
							</a>
						</div>

						<div className="mt-10 grid gap-5 md:grid-cols-3">
							{DEMO_ACCOUNTS.map((account) => (
								<div
									key={account.role}
									className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5"
								>
									<div>
										<div className="flex items-center justify-between gap-2">
											<h3 className="text-base font-bold text-zinc-900">
												{account.role}
											</h3>
											<span className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-600">
												{account.badge}
											</span>
										</div>
										<p className="mt-2 text-sm leading-relaxed text-zinc-600">
											{account.permissions}
										</p>
									</div>

									<div className="mt-5 space-y-2.5 rounded-xl border border-zinc-200/80 bg-[#FAF9F6] p-3">
										<div className="flex items-center justify-between gap-2">
											<div className="min-w-0">
												<p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
													Email
												</p>
												<p className="truncate font-mono text-xs text-zinc-900">
													{account.email}
												</p>
											</div>
											<CopyButton
												value={account.email}
												label={`email ${account.role}`}
											/>
										</div>

										<div className="flex items-center justify-between gap-2 border-t border-zinc-200/80 pt-2.5">
											<div className="min-w-0">
												<p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
													Password
												</p>
												<p className="font-mono text-xs text-zinc-900">
													{account.password}
												</p>
											</div>
											<CopyButton
												value={account.password}
												label={`password ${account.role}`}
											/>
										</div>
									</div>
								</div>
							))}
						</div>
					</div>
				</section>

				{/* Panduan Setup UMKM & Deploy */}
				<section id="setup" className="py-16 sm:py-20">
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<div className="rounded-2xl border border-zinc-200 bg-white p-6 sm:p-10">
							<div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
								<div className="max-w-2xl">
									<p className="font-mono text-xs font-semibold tracking-wider text-orange-600 uppercase">
										Panduan Setup UMKM
									</p>
									<h2 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
										Deploy untuk toko Anda sendiri
									</h2>
									<p className="mt-2.5 text-sm leading-relaxed text-zinc-600 sm:text-base">
										Cocok untuk warung, kedai kopi, hingga toko retail yang
										ingin menjalankan sistem POS mandiri di Cloudflare Free
										Tier.
									</p>
								</div>

								<a
									href={DEPLOY_URL}
									target="_blank"
									rel="noreferrer"
									className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-semibold text-white transition-[transform,background-color] duration-150 ease-[var(--ease-out)] hover:bg-orange-500 active:scale-[0.97]"
								>
									<Rocket className="h-4 w-4" />
									<span>Deploy to Cloudflare</span>
								</a>
							</div>

							<div className="mt-8 grid gap-5 border-t border-zinc-200 pt-8 sm:grid-cols-2 lg:grid-cols-4">
								{SETUP_STEPS.map((item) => (
									<div key={item.step}>
										<span className="font-mono text-xs font-semibold text-orange-600">
											LANGKAH {item.step}
										</span>
										<h3 className="mt-1.5 text-sm font-bold text-zinc-900">
											{item.title}
										</h3>
										<p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
											{item.description}
										</p>
									</div>
								))}
							</div>
						</div>
					</div>
				</section>
			</main>

			{/* Footer */}
			<footer className="border-t border-zinc-200/80 py-8">
				<div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm text-zinc-500 sm:flex-row sm:px-6">
					<p>
						© {new Date().getFullYear()}{" "}
						<span className="font-semibold text-zinc-800">POS Kasir</span> ·{" "}
						<span className="font-mono text-xs">kasir.agprastyo.com</span>
					</p>
					<div className="flex items-center gap-5">
						<a
							href={LIVE_DEMO_URL}
							target="_blank"
							rel="noreferrer"
							className="transition-colors duration-150 hover:text-zinc-900"
						>
							Live Demo
						</a>
						<a
							href={REPO_URL}
							target="_blank"
							rel="noreferrer"
							className="transition-colors duration-150 hover:text-zinc-900"
						>
							GitHub Repository
						</a>
					</div>
				</div>
			</footer>
		</div>
	);
}
