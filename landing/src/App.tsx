import {
	ArrowUpRight,
	Check,
	Copy,
	Minus,
	Plus,
	Printer,
	X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

const LIVE_DEMO_URL = "https://app-kasir.agprastyo.com";
const REPO_URL = "https://github.com/agpprastyo/POS-kasir";
const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${encodeURIComponent(`${REPO_URL}/tree/master/api`)}`;

type MenuItem = {
	id: string;
	name: string;
	short: string;
	price: number;
};

const SAMPLE_MENU: MenuItem[] = [
	{ id: "kopi", name: "Kopi Susu Aren", short: "KOPI", price: 18000 },
	{ id: "croissant", name: "Butter Croissant", short: "ROTI", price: 22000 },
	{ id: "teh", name: "Es Teh Leci", short: "TEH", price: 14000 },
];

const PREVIEW_PRODUCTS = [
	{ name: "Kopi Susu Aren", price: 18000, stock: 42 },
	{ name: "Americano", price: 16000, stock: 57 },
	{ name: "Butter Croissant", price: 22000, stock: 9 },
	{ name: "Es Teh Leci", price: 14000, stock: 31 },
	{ name: "Matcha Latte", price: 24000, stock: 18 },
	{ name: "Pisang Goreng", price: 12000, stock: 0 },
	{ name: "Roti Bakar", price: 20000, stock: 14 },
	{ name: "Air Mineral", price: 6000, stock: 80 },
];

const PREVIEW_CART = [
	{ name: "Kopi Susu Aren", qty: 2, price: 18000 },
	{ name: "Butter Croissant", qty: 1, price: 22000 },
	{ name: "Es Teh Leci", qty: 1, price: 14000 },
];

const FEATURES = [
	{
		title: "Cetak Bluetooth",
		description:
			"Struk ESC/POS 58/80mm dikirim langsung dari Chrome atau Edge.",
	},
	{
		title: "Order real-time",
		description:
			"Durable Objects menyiarkan event order ke semua kasir lewat WebSocket.",
	},
	{
		title: "Katalog & foto",
		description: "Harga modal, harga jual, dan foto produk tersimpan di R2.",
	},
	{
		title: "Multi-role",
		description: "Admin, Manager, dan Cashier punya hak akses terpisah.",
	},
	{
		title: "Laporan penjualan",
		description: "Omzet dan margin bisa dibuka dari browser mana saja.",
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
		role: "Rate limiting, idempotency key, dan cache pengaturan toko.",
	},
	{
		component: "Real-Time State",
		service: "Durable Objects",
		role: "OrderSyncDO menyiarkan event order real-time lewat WebSocket Hibernation.",
	},
	{
		component: "Scheduled Jobs",
		service: "Cron Triggers",
		role: "Auto-close shift yang terbuka lebih dari 12 jam, setiap hari pukul 03:00 UTC.",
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
		email: "admin@example.com",
		password: "passwordrahasia",
		permissions:
			"Kelola user, pengaturan toko, produk, stok, transaksi, dan seluruh laporan.",
	},
	{
		role: "Manager",
		email: "manager@example.com",
		password: "passwordrahasia",
		permissions: "Kelola produk dan stok, serta lihat laporan penjualan.",
	},
	{
		role: "Cashier",
		email: "cashier@example.com",
		password: "passwordrahasia",
		permissions: "Proses transaksi di layar kasir dan cetak struk Bluetooth.",
	},
] as const;

// Resource names mirror api/wrangler.jsonc (top-level env).
const CLI_SETUP_SNIPPET = `git clone ${REPO_URL}.git
cd POS-kasir/api && npm install --legacy-peer-deps
npx wrangler login
npx wrangler d1 create pos_kasir_db
npx wrangler r2 bucket create pos-kasir-assets
npx wrangler kv namespace create KV
# salin database_id & id KV ke wrangler.jsonc
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler d1 migrations apply pos_kasir_db --remote
npm run db:seed:remote
node scripts/create-admin.mjs --email EMAIL --password PASSWORD --remote
npx wrangler deploy`;

function formatRupiah(amount: number): string {
	return new Intl.NumberFormat("id-ID", {
		style: "currency",
		currency: "IDR",
		maximumFractionDigits: 0,
	}).format(amount);
}

function CopyButton({ value, label }: { value: string; label: string }) {
	const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
	const timer = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			setStatus("copied");
		} catch {
			setStatus("failed");
		}
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => setStatus("idle"), 1800);
	};

	return (
		<button
			type="button"
			onClick={handleCopy}
			aria-label={`Salin ${label}`}
			className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700"
		>
			{status === "copied" ? (
				<Check className="h-3.5 w-3.5 text-orange-500" aria-hidden="true" />
			) : (
				<Copy className="h-3.5 w-3.5" aria-hidden="true" />
			)}
			<span aria-live="polite">
				{status === "copied"
					? "Tersalin"
					: status === "failed"
						? "Gagal menyalin"
						: "Salin"}
			</span>
		</button>
	);
}

function ReceiptUnit() {
	const [cart, setCart] = useState<Record<string, number>>({
		kopi: 2,
		croissant: 1,
	});
	const [printedAt, setPrintedAt] = useState<string | null>(null);

	const updateQty = (id: string, delta: number) => {
		setPrintedAt(null);
		setCart((prev) => ({
			...prev,
			[id]: Math.max(0, (prev[id] ?? 0) + delta),
		}));
	};

	const lines = SAMPLE_MENU.filter((item) => (cart[item.id] ?? 0) > 0);
	const total = lines.reduce(
		(sum, item) => sum + item.price * (cart[item.id] ?? 0),
		0,
	);

	const handlePrint = () => {
		setPrintedAt(
			new Date().toLocaleTimeString("id-ID", {
				hour: "2-digit",
				minute: "2-digit",
				second: "2-digit",
			}),
		);
	};

	return (
		<div className="mx-auto w-full max-w-[320px] border border-zinc-950 bg-zinc-900 p-3">
			<div className="grid grid-cols-3 gap-2">
				{SAMPLE_MENU.map((item) => (
					<button
						key={item.id}
						type="button"
						onClick={() => updateQty(item.id, 1)}
						aria-label={`Tambah ${item.name}`}
						className="cursor-pointer rounded-sm border-b-4 border-zinc-400 bg-zinc-100 px-2 py-2.5 text-left transition-[transform,border-width] duration-75 hover:bg-white active:translate-y-0.5 active:border-b-2"
					>
						<span className="block font-mono text-xs font-semibold text-zinc-950">
							{item.short}
						</span>
						<span className="block font-mono text-[10px] text-zinc-700">
							{item.price / 1000}K
						</span>
					</button>
				))}
			</div>

			<div className="receipt-zigzag mx-auto mt-3 w-[232px] bg-white px-3 pt-3 pb-6 font-mono text-[11px] leading-tight text-zinc-950">
				<p className="text-center font-semibold">KOPI & ROTI NUSANTARA</p>
				<p className="text-center text-zinc-700">
					{printedAt ? `#TRX-0428 ${printedAt}` : "#TRX-0428"}
				</p>
				<hr className="my-1.5 border-0 border-t border-dashed border-zinc-700" />
				{lines.length === 0 ? (
					<p className="py-2 text-center text-zinc-700">Tekan tombol produk</p>
				) : (
					<ul className="space-y-1">
						{lines.map((item) => {
							const qty = cart[item.id] ?? 0;
							return (
								<li key={item.id}>
									<div className="flex items-center justify-between gap-1">
										<span className="truncate">{item.name}</span>
										<span className="flex shrink-0">
											<button
												type="button"
												onClick={() => updateQty(item.id, -1)}
												aria-label={`Kurangi 1 ${item.name} di struk`}
												className="inline-flex h-6 w-6 cursor-pointer items-center justify-center hover:bg-zinc-200"
											>
												<Minus className="h-3 w-3" aria-hidden="true" />
											</button>
											<button
												type="button"
												onClick={() => updateQty(item.id, 1)}
												aria-label={`Tambah 1 ${item.name} di struk`}
												className="inline-flex h-6 w-6 cursor-pointer items-center justify-center hover:bg-zinc-200"
											>
												<Plus className="h-3 w-3" aria-hidden="true" />
											</button>
											<button
												type="button"
												onClick={() => updateQty(item.id, -qty)}
												aria-label={`Hapus ${item.name} dari struk`}
												className="inline-flex h-6 w-6 cursor-pointer items-center justify-center hover:bg-zinc-200"
											>
												<X className="h-3 w-3" aria-hidden="true" />
											</button>
										</span>
									</div>
									<div className="flex justify-between text-zinc-700">
										<span>
											{qty} x {item.price.toLocaleString("id-ID")}
										</span>
										<span className="text-zinc-950">
											{(item.price * qty).toLocaleString("id-ID")}
										</span>
									</div>
								</li>
							);
						})}
					</ul>
				)}
				<hr className="my-1.5 border-0 border-t border-dashed border-zinc-700" />
				<div
					aria-live="polite"
					className="flex justify-between text-xs font-semibold"
				>
					<span>TOTAL</span>
					<span>{formatRupiah(total)}</span>
				</div>
				<p className="mt-2 text-center text-zinc-700">TERIMA KASIH</p>
			</div>

			<button
				type="button"
				onClick={handlePrint}
				disabled={lines.length === 0}
				className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-sm bg-orange-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-300"
			>
				<Printer className="h-3.5 w-3.5" aria-hidden="true" />
				Cetak struk
			</button>
			<p
				aria-live="polite"
				className="mt-2 h-4 text-center font-mono text-[11px] text-zinc-300"
			>
				{printedAt ? `Terkirim ke printer 58mm · ${printedAt}` : ""}
			</p>
		</div>
	);
}

function AppPreview() {
	const total = PREVIEW_CART.reduce((sum, i) => sum + i.qty * i.price, 0);

	return (
		<figure className="border border-zinc-950 bg-white">
			<div className="flex items-center gap-3 border-b border-zinc-300/70 bg-zinc-100 px-3 py-2">
				<span aria-hidden="true" className="flex gap-1">
					<span className="h-2 w-2 bg-zinc-400" />
					<span className="h-2 w-2 bg-zinc-400" />
					<span className="h-2 w-2 bg-zinc-400" />
				</span>
				<span className="flex-1 border border-zinc-300/70 bg-white px-2 py-0.5 font-mono text-[11px] text-zinc-700">
					app-kasir.agprastyo.com/pos
				</span>
			</div>
			<div aria-hidden="true" className="grid md:grid-cols-[1fr_260px]">
				<div className="p-3 sm:p-4">
					<div className="border border-zinc-300/70 px-2.5 py-1.5 text-xs text-zinc-700">
						Cari produk atau scan SKU…
					</div>
					<div className="mt-3 flex gap-4 border-b border-zinc-300/70 text-xs">
						<span className="border-b-2 border-orange-600 pb-1.5 font-semibold text-zinc-950">
							Semua
						</span>
						<span className="pb-1.5 text-zinc-700">Minuman</span>
						<span className="pb-1.5 text-zinc-700">Makanan</span>
					</div>
					<div className="mt-3 grid grid-cols-2 border-t border-l border-zinc-300/70 sm:grid-cols-4">
						{PREVIEW_PRODUCTS.map((p) => (
							<div
								key={p.name}
								className={`border-r border-b border-zinc-300/70 p-2.5 ${p.stock === 0 ? "bg-zinc-100" : ""}`}
							>
								<div className="aspect-[3/1] bg-zinc-200" />
								<p className="mt-2 truncate text-xs font-medium text-zinc-950">
									{p.name}
								</p>
								<div className="mt-0.5 flex justify-between font-mono text-[11px] text-zinc-700">
									<span>{formatRupiah(p.price)}</span>
									<span>{p.stock === 0 ? "habis" : `stok ${p.stock}`}</span>
								</div>
							</div>
						))}
					</div>
				</div>
				<div className="flex flex-col border-t border-zinc-300/70 p-3 sm:p-4 md:border-t-0 md:border-l">
					<p className="text-xs font-semibold text-zinc-950">
						Keranjang · Meja 4
					</p>
					<ul className="mt-2 divide-y divide-zinc-300/70 text-xs">
						{PREVIEW_CART.map((i) => (
							<li key={i.name} className="flex justify-between py-2">
								<span className="text-zinc-950">
									{i.qty}× {i.name}
								</span>
								<span className="font-mono text-zinc-700">
									{(i.qty * i.price).toLocaleString("id-ID")}
								</span>
							</li>
						))}
					</ul>
					<div className="mt-auto border-t border-zinc-950 pt-2">
						<div className="flex justify-between text-sm font-semibold text-zinc-950">
							<span>Total</span>
							<span className="font-mono">{formatRupiah(total)}</span>
						</div>
						<div className="mt-3 bg-orange-700 py-2 text-center text-xs font-semibold text-white">
							Bayar
						</div>
					</div>
				</div>
			</div>
			<figcaption className="sr-only">
				Pratinjau layar kasir: grid produk, keranjang, total, dan tombol bayar.
			</figcaption>
		</figure>
	);
}

export function App() {
	const [activeRole, setActiveRole] =
		useState<(typeof DEMO_ACCOUNTS)[number]["role"]>("Admin");

	const handleTabKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
		const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
		if (!keys.includes(e.key)) return;
		e.preventDefault();
		const last = DEMO_ACCOUNTS.length - 1;
		const current = DEMO_ACCOUNTS.findIndex((a) => a.role === activeRole);
		const next =
			e.key === "Home"
				? 0
				: e.key === "End"
					? last
					: e.key === "ArrowRight"
						? (current + 1) % DEMO_ACCOUNTS.length
						: (current - 1 + DEMO_ACCOUNTS.length) % DEMO_ACCOUNTS.length;
		setActiveRole(DEMO_ACCOUNTS[next].role);
		e.currentTarget
			.querySelectorAll<HTMLButtonElement>('[role="tab"]')
			[next]?.focus();
	};

	const selectedAccount =
		DEMO_ACCOUNTS.find((account) => account.role === activeRole) ??
		DEMO_ACCOUNTS[0];

	return (
		<div className="min-h-screen bg-[#F4F3EF] text-zinc-950 antialiased selection:bg-orange-600/20 selection:text-zinc-950">
			<header className="sticky top-0 z-30 border-b border-zinc-300/70 bg-[#F4F3EF]">
				<div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
					<a
						href="#top"
						className="flex items-center gap-2 text-sm font-semibold tracking-tight"
					>
						<span aria-hidden="true" className="h-2.5 w-2.5 bg-orange-600" />
						POS Kasir
					</a>
					<nav
						aria-label="Navigasi utama"
						className="hidden items-center gap-6 text-sm text-zinc-700 md:flex"
					>
						<a href="#fitur" className="hover:text-zinc-950">
							Fitur
						</a>
						<a href="#arsitektur" className="hover:text-zinc-950">
							Arsitektur
						</a>
						<a href="#demo" className="hover:text-zinc-950">
							Demo
						</a>
					</nav>
					<a
						href={REPO_URL}
						target="_blank"
						rel="noreferrer"
						className="border border-zinc-950 px-3 py-1.5 text-xs font-medium hover:bg-zinc-950 hover:text-white"
					>
						GitHub
					</a>
				</div>
			</header>

			<main id="top">
				<section className="pt-14 pb-20 sm:pt-20 sm:pb-28">
					<div className="mx-auto grid max-w-6xl gap-14 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
						<div className="lg:col-span-7">
							<h1 className="text-4xl font-semibold leading-[1.03] tracking-[-0.03em] sm:text-6xl">
								Kasir di browser. Struk langsung ke printer.
							</h1>
							<p className="mt-6 max-w-lg text-lg text-zinc-700">
								POS open-source untuk UMKM di Cloudflare Workers, cetak struk
								thermal lewat Web Bluetooth.
							</p>
							<div className="mt-8 flex flex-wrap gap-3">
								<a
									href={LIVE_DEMO_URL}
									target="_blank"
									rel="noreferrer"
									className="inline-flex items-center gap-1.5 rounded-sm bg-orange-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-800"
								>
									Coba Live Demo
									<ArrowUpRight className="h-4 w-4" aria-hidden="true" />
								</a>
								<a
									href={DEPLOY_URL}
									target="_blank"
									rel="noreferrer"
									className="inline-flex items-center rounded-sm border border-zinc-950 px-4 py-2.5 text-sm font-semibold hover:bg-zinc-950 hover:text-white"
								>
									Deploy to Cloudflare
								</a>
							</div>
						</div>
						<div className="lg:col-span-5">
							<ReceiptUnit />
						</div>
					</div>
				</section>

				<section
					id="fitur"
					className="scroll-mt-16 border-t border-zinc-300/70 pt-12 pb-16 sm:pt-16"
				>
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
							Layar kasir yang dipakai sehari-hari
						</h2>
						<div className="mt-8">
							<AppPreview />
						</div>
						<ul className="mt-10 flex flex-col divide-y divide-zinc-300/70 border-y border-zinc-300/70 lg:flex-row lg:divide-x lg:divide-y-0">
							{FEATURES.map((f) => (
								<li key={f.title} className="flex-1 py-4 lg:px-4 lg:first:pl-0">
									<h3 className="text-sm font-semibold">{f.title}</h3>
									<p className="mt-1 text-sm text-zinc-700">{f.description}</p>
								</li>
							))}
						</ul>
					</div>
				</section>

				<section
					id="arsitektur"
					className="scroll-mt-16 bg-zinc-950 py-24 text-zinc-100 sm:py-32"
				>
					<div className="mx-auto max-w-6xl px-4 sm:px-6">
						<h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
							Spesifikasi arsitektur
						</h2>
						<div className="mt-10 overflow-x-auto border-y border-zinc-800">
							<table className="w-full min-w-[640px] border-collapse text-left text-sm">
								<thead>
									<tr className="border-b border-zinc-800 font-mono text-xs uppercase tracking-wider text-zinc-400">
										<th className="py-3 pr-6 font-medium">Komponen</th>
										<th className="py-3 pr-6 font-medium">Layanan</th>
										<th className="py-3 font-medium">Peran</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-zinc-800">
									{ARCHITECTURE_ROWS.map((row) => (
										<tr key={row.component}>
											<td className="whitespace-nowrap py-3 pr-6 font-medium">
												{row.component}
											</td>
											<td className="whitespace-nowrap py-3 pr-6 font-mono text-xs text-orange-500">
												{row.service}
											</td>
											<td className="py-3 text-zinc-300">{row.role}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</div>
				</section>

				<section
					id="demo"
					className="scroll-mt-16 border-t border-zinc-800 bg-zinc-950 py-16 text-zinc-100 sm:py-20"
				>
					<div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-2">
						<div className="min-w-0">
							<h2 className="text-2xl font-semibold tracking-tight">
								Live demo
							</h2>
							<div
								role="tablist"
								aria-label="Pilih peran akun demo"
								onKeyDown={handleTabKeys}
								className="mt-6 inline-flex border border-zinc-700"
							>
								{DEMO_ACCOUNTS.map((account) => {
									const isActive = account.role === selectedAccount.role;
									return (
										<button
											key={account.role}
											type="button"
											role="tab"
											id={`tab-${account.role}`}
											aria-selected={isActive}
											tabIndex={isActive ? 0 : -1}
											aria-controls="demo-panel"
											onClick={() => setActiveRole(account.role)}
											className={`cursor-pointer px-3.5 py-1.5 text-xs font-medium ${
												isActive
													? "bg-zinc-100 text-zinc-950"
													: "text-zinc-300 hover:bg-zinc-800"
											}`}
										>
											{account.role}
										</button>
									);
								})}
							</div>
							<div
								id="demo-panel"
								role="tabpanel"
								aria-labelledby={`tab-${selectedAccount.role}`}
								className="mt-4 border-y border-zinc-800 font-mono text-xs"
							>
								{(["email", "password"] as const).map((field) => (
									<div
										key={field}
										className="flex items-center justify-between gap-3 border-b border-zinc-800 py-2.5"
									>
										<span className="w-14 shrink-0 text-zinc-400 sm:w-20">
											{field}
										</span>
										<code className="min-w-0 flex-1 truncate text-zinc-100">
											{selectedAccount[field]}
										</code>
										<CopyButton
											key={`${selectedAccount.role}-${field}`}
											value={selectedAccount[field]}
											label={`${field} ${selectedAccount.role}`}
										/>
									</div>
								))}
								<p className="py-2.5 font-sans text-sm text-zinc-300">
									{selectedAccount.permissions}
								</p>
							</div>
							<a
								href={LIVE_DEMO_URL}
								target="_blank"
								rel="noreferrer"
								className="mt-6 inline-flex items-center gap-1.5 rounded-sm bg-zinc-100 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-white"
							>
								Buka app-kasir.agprastyo.com
								<ArrowUpRight className="h-4 w-4" aria-hidden="true" />
							</a>
						</div>

						<div id="setup" className="min-w-0">
							<h2 className="text-2xl font-semibold tracking-tight">
								Self-host
							</h2>
							<div className="mt-6 border border-zinc-800 bg-black">
								<div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
									<span className="font-mono text-xs text-zinc-300">
										wrangler-setup.sh
									</span>
									<CopyButton
										value={CLI_SETUP_SNIPPET}
										label="perintah setup"
									/>
								</div>
								<pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-zinc-200">
									<code>{CLI_SETUP_SNIPPET}</code>
								</pre>
							</div>
							<a
								href={DEPLOY_URL}
								target="_blank"
								rel="noreferrer"
								className="mt-6 inline-flex items-center gap-1.5 rounded-sm bg-orange-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-800"
							>
								Deploy to Cloudflare
								<ArrowUpRight className="h-4 w-4" aria-hidden="true" />
							</a>
						</div>
					</div>
				</section>
			</main>

			<footer className="border-t border-zinc-800 bg-zinc-950 py-8 text-zinc-400">
				<div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-xs sm:flex-row sm:items-center sm:px-6">
					<p>POS Kasir — open-source point of sale di Cloudflare Workers.</p>
					<div className="flex items-center gap-5">
						<a
							href={LIVE_DEMO_URL}
							target="_blank"
							rel="noreferrer"
							className="hover:text-zinc-100"
						>
							Live Demo
						</a>
						<a
							href={REPO_URL}
							target="_blank"
							rel="noreferrer"
							className="hover:text-zinc-100"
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
