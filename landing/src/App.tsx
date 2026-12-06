import { ArrowUpRight, Copy, Printer } from "lucide-react";
import type { KeyboardEvent } from "react";
import { useRef, useState } from "react";
import { Toaster, toast } from "sonner";

const DEMO_URL = "https://app-kasir.agprastyo.com";
const REPO_URL = "https://github.com/agpprastyo/POS-kasir";
const DEPLOY_URL =
	"https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fagpprastyo%2FPOS-kasir%2Ftree%2Fmaster%2Fapi";

const PRODUCTS = [
	{ sku: "KP-001", name: "Kopi Susu", price: 18000 },
	{ sku: "KP-002", name: "Americano", price: 15000 },
	{ sku: "RT-014", name: "Roti Bakar", price: 22000 },
	{ sku: "RT-021", name: "Croissant", price: 20000 },
	{ sku: "MN-007", name: "Nasi Goreng", price: 28000 },
	{ sku: "MN-012", name: "Teh Tarik", price: 12000 },
];

const SPECS = [
	{
		title: "Web Bluetooth ESC/POS",
		body: "Pengaturan printer Bluetooth 58mm atau 80mm tersedia di aplikasi. Cetak lewat Web Bluetooth di browser Chromium seperti Chrome atau Edge.",
	},
	{
		title: "Sinkronisasi Multi-Kasir",
		body: "Durable Objects menyiarkan event order ke semua kasir yang terhubung lewat WebSocket.",
	},
	{
		title: "Aset di R2, Data di D1",
		body: "Foto produk, logo toko, dan avatar disimpan di R2. Transaksi dan katalog disimpan di D1 (SQLite).",
	},
	{
		title: "Akses 3 Peran",
		body: "Admin, Manager, dan Cashier punya hak akses terpisah. Laporan penjualan dan stok menipis hanya untuk Manager ke atas.",
	},
];

const ARCH = [
	["Hono / Workers", "API & routing"],
	["D1", "SQLite edge"],
	["R2", "Foto produk"],
	["KV", "Cache, rate limit, idempotency"],
	["Durable Objects", "State real-time antar kasir"],
	["Cron", "Auto-close shift"],
	["Web Bluetooth", "Printer thermal"],
];

const ROLES = ["Admin", "Manager", "Cashier"] as const;
const PASSWORD = "passwordrahasia";

const CLI_SETUP = [
	"git clone https://github.com/agpprastyo/POS-kasir.git",
	"cd POS-kasir/api && npm install --legacy-peer-deps",
	"npx wrangler login",
	"npx wrangler d1 create pos_kasir_db",
	"npx wrangler r2 bucket create pos-kasir-assets",
	"npx wrangler kv namespace create KV",
	"# salin database_id (D1) dan id (KV) ke wrangler.jsonc",
];

const CLI_DEPLOY = [
	"npx wrangler secret put BETTER_AUTH_SECRET",
	"npx wrangler d1 migrations apply pos_kasir_db --remote",
	"npm run db:seed:remote",
	"npx wrangler deploy",
	"node scripts/create-admin.mjs --email EMAIL --password PASSWORD --remote",
];

const idr = new Intl.NumberFormat("id-ID", {
	style: "currency",
	currency: "IDR",
	maximumFractionDigits: 0,
});
const rupiah = (n: number) => idr.format(n);

async function copyText(text: string, label: string) {
	try {
		await navigator.clipboard.writeText(text);
		toast.success(`${label} disalin`, { id: "copy" });
	} catch {
		toast.error(`Gagal menyalin ${label.toLowerCase()}`, { id: "copy" });
	}
}

const btn =
	"inline-flex min-h-8 items-center justify-center gap-1.5 rounded-none px-3 text-sm font-medium transition-colors duration-150";
const darkCopy = `${btn} border border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800`;

function TopBar() {
	return (
		<header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-zinc-300 bg-[#F2F1EC] px-4 sm:px-6">
			<span className="font-mono text-xs font-semibold uppercase tracking-widest text-zinc-950">
				POS KASIR
			</span>
			<span className="hidden font-mono text-xs uppercase tracking-widest text-zinc-700 md:block">
				CF WORKERS · D1 · WEB BLUETOOTH
			</span>
			<nav className="flex items-center gap-3 sm:gap-5">
				<a
					href={REPO_URL}
					className="inline-flex min-h-6 items-center text-sm font-medium text-zinc-950 underline-offset-4 hover:underline"
				>
					GitHub
				</a>
				<a
					href={DEMO_URL}
					className={`${btn} bg-zinc-950 text-white hover:bg-zinc-800`}
				>
					Buka Live Demo ↗
				</a>
			</nav>
		</header>
	);
}

function Receipt({
	lines,
	total,
	onPrint,
}: {
	lines: { sku: string; name: string; price: number; qty: number }[];
	total: number;
	onPrint: () => void;
}) {
	const [stamp] = useState(() =>
		new Date().toLocaleString("id-ID", {
			dateStyle: "short",
			timeStyle: "short",
		}),
	);
	return (
		<div className="flex flex-col items-center gap-6">
			<div className="receipt-zigzag w-full max-w-[272px] bg-white px-4 pb-6 pt-5 font-mono text-[11px] leading-snug text-zinc-950">
				<p className="text-center font-semibold uppercase tracking-wider">
					Kedai Contoh
				</p>
				<p className="text-center text-zinc-700">Jl. Edge No. 1</p>
				<p className="mt-2 flex justify-between text-zinc-700">
					<span>{stamp}</span>
					<span>Kasir: Cashier</span>
				</p>
				<hr className="my-2 border-t border-dashed border-zinc-950" />
				{lines.length === 0 ? (
					<p className="py-3 text-center text-zinc-700">
						Belum ada item. Pilih produk.
					</p>
				) : (
					<ul>
						{lines.map((l) => (
							<li key={l.sku} className="mb-1">
								<div className="uppercase">{l.name}</div>
								<div className="flex justify-between text-zinc-700">
									<span>
										{l.qty} x {l.price.toLocaleString("id-ID")}
									</span>
									<span className="text-zinc-950">
										{(l.qty * l.price).toLocaleString("id-ID")}
									</span>
								</div>
							</li>
						))}
					</ul>
				)}
				<hr className="my-2 border-t border-dashed border-zinc-950" />
				<p
					aria-live="polite"
					className="flex justify-between text-xs font-semibold uppercase"
				>
					<span>Total</span>
					<span>{rupiah(total)}</span>
				</p>
				<p className="mt-3 text-center text-zinc-700">
					Terima kasih. Simpan struk ini.
				</p>
			</div>
			<button
				type="button"
				onClick={onPrint}
				className={`${btn} min-h-10 bg-zinc-950 text-white hover:bg-zinc-800`}
			>
				<Printer size={16} aria-hidden="true" />
				Test Print 58mm (ESC/POS)
			</button>
		</div>
	);
}

function Workbench() {
	const [qty, setQty] = useState<Record<string, number>>({});
	const lines = PRODUCTS.filter((p) => qty[p.sku]).map((p) => ({
		...p,
		qty: qty[p.sku],
	}));
	const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
	const add = (sku: string) =>
		setQty((q) => ({ ...q, [sku]: (q[sku] ?? 0) + 1 }));
	const sub = (sku: string) =>
		setQty((q) => {
			const { [sku]: cur = 0, ...rest } = q;
			return cur > 1 ? { ...rest, [sku]: cur - 1 } : rest;
		});
	const print = () => {
		if (lines.length === 0) {
			toast.error("Struk kosong. Tambah item dulu.", { id: "print" });
			return;
		}
		toast.success("Struk terkirim ke printer 58mm (simulasi)", {
			id: "print",
		});
	};

	return (
		<div className="grid scroll-mt-14 border-b border-zinc-300 lg:grid-cols-12">
			<div className="bg-[#EAE8E1] px-4 py-6 sm:px-6 lg:col-span-7 lg:py-10">
				<div className="mb-4 flex items-center justify-between gap-3">
					<h2 className="text-sm font-semibold text-zinc-950">Keypad produk</h2>
					<button
						type="button"
						onClick={() => setQty({})}
						className={`${btn} border border-zinc-950 text-zinc-950 hover:bg-zinc-950 hover:text-white`}
					>
						Reset
					</button>
				</div>
				<div className="grid grid-cols-2 gap-px border border-zinc-300 bg-zinc-300 sm:grid-cols-3">
					{PRODUCTS.map((p) => {
						const n = qty[p.sku] ?? 0;
						return (
							<div key={p.sku} className="relative bg-[#F2F1EC]">
								<button
									type="button"
									onClick={() => add(p.sku)}
									aria-label={`Tambah ${p.name}, ${rupiah(p.price)}, jumlah ${n}`}
									className="flex min-h-32 w-full flex-col sm:min-h-40 justify-between p-3 text-left transition-colors duration-150 hover:bg-white active:bg-zinc-200"
								>
									<span className="font-mono text-xs text-zinc-700">
										{p.sku}
									</span>
									<span>
										<span className="block text-base font-medium leading-tight text-zinc-950">
											{p.name}
										</span>
										<span className="mt-1 block font-mono text-sm text-zinc-950">
											{rupiah(p.price)}
										</span>
									</span>
								</button>
								<span
									aria-hidden="true"
									className={`pointer-events-none absolute right-2 top-2 min-w-6 border px-1 text-center font-mono text-xs ${
										n
											? "border-zinc-950 bg-zinc-950 text-white"
											: "border-zinc-300 text-zinc-700"
									}`}
								>
									×{n}
								</span>
								<button
									type="button"
									onClick={() => sub(p.sku)}
									disabled={!n}
									aria-label={`Kurangi ${p.name}`}
									className="absolute bottom-2 right-2 inline-flex size-7 items-center justify-center border border-zinc-950 bg-[#F2F1EC] font-mono text-sm text-zinc-950 hover:bg-zinc-950 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[#F2F1EC] disabled:hover:text-zinc-950"
								>
									-
								</button>
							</div>
						);
					})}
				</div>
			</div>
			<div className="border-t border-zinc-300 bg-[#F2F1EC] px-4 py-10 sm:px-6 lg:col-span-5 lg:border-l lg:border-t-0 lg:px-12 lg:py-14">
				<Receipt lines={lines} total={total} onPrint={print} />
			</div>
		</div>
	);
}

function Hero() {
	return (
		<section>
			<div className="grid border-b border-zinc-300 lg:grid-cols-12">
				<div className="px-4 pb-10 pt-12 sm:px-6 sm:pt-16 lg:col-span-8 lg:pb-16 lg:pt-24">
					<h1 className="text-4xl font-medium leading-[0.98] tracking-[-0.04em] text-zinc-950 sm:text-6xl lg:text-7xl">
						Kasir browser. Cetak struk langsung.
					</h1>
				</div>
				<div className="flex flex-col justify-end gap-6 border-t border-zinc-300 px-4 py-8 sm:px-6 lg:col-span-4 lg:border-l lg:border-t-0">
					<p className="text-base text-zinc-950">
						POS untuk UMKM yang berjalan di Cloudflare edge. Buka di browser,
						sambungkan printer Bluetooth, langsung jualan.
					</p>
					<div className="flex flex-wrap gap-3">
						<a
							href={DEMO_URL}
							className={`${btn} min-h-10 bg-[#EA580C] px-4 font-semibold text-zinc-950 hover:bg-orange-500`}
						>
							Coba Demo
						</a>
						<a
							href="#self-host"
							className={`${btn} min-h-10 border border-zinc-950 px-4 text-zinc-950 hover:bg-zinc-950 hover:text-white`}
						>
							Deploy Worker
						</a>
					</div>
				</div>
			</div>
			<Workbench />
		</section>
	);
}

function SpecStrip() {
	return (
		<section className="grid grid-cols-1 divide-y divide-zinc-300 border-b border-zinc-300 sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
			{SPECS.map((s) => (
				<div key={s.title} className="px-4 py-6 sm:px-6 sm:py-8">
					<h2 className="text-sm font-semibold text-zinc-950">{s.title}</h2>
					<p className="mt-2 text-sm text-zinc-700">{s.body}</p>
				</div>
			))}
		</section>
	);
}

function DemoRow({ label, value }: { label: string; value: string }) {
	return (
		<div className="flex items-center justify-between gap-3 border-b border-zinc-800 py-3">
			<div className="min-w-0">
				<div className="text-xs text-zinc-300">{label}</div>
				<div className="break-all font-mono text-sm text-[#F4F4F5]">
					{value}
				</div>
			</div>
			<button
				type="button"
				onClick={() => copyText(value, label)}
				aria-label={`Salin ${label}`}
				className={`${darkCopy} shrink-0`}
			>
				<Copy size={14} aria-hidden="true" />
				Salin
			</button>
		</div>
	);
}

function Tabs() {
	const [role, setRole] = useState(0);
	const refs = useRef<(HTMLButtonElement | null)[]>([]);
	const email = `${ROLES[role].toLowerCase()}@example.com`;

	const onKey = (e: KeyboardEvent) => {
		const next =
			e.key === "ArrowRight"
				? (role + 1) % ROLES.length
				: e.key === "ArrowLeft"
					? (role + ROLES.length - 1) % ROLES.length
					: e.key === "Home"
						? 0
						: e.key === "End"
							? ROLES.length - 1
							: -1;
		if (next < 0) return;
		e.preventDefault();
		setRole(next);
		refs.current[next]?.focus();
	};

	return (
		<div className="min-w-0 px-4 py-8 sm:px-6 lg:py-12">
			<h2 className="text-sm font-semibold">Akun demo</h2>
			<div
				role="tablist"
				aria-label="Peran akun demo"
				className="mt-4 flex border border-zinc-800"
			>
				{ROLES.map((r, i) => (
					<button
						key={r}
						ref={(el) => {
							refs.current[i] = el;
						}}
						type="button"
						role="tab"
						id={`tab-${r}`}
						aria-selected={role === i}
						aria-controls="demo-panel"
						tabIndex={role === i ? 0 : -1}
						onClick={() => setRole(i)}
						onKeyDown={onKey}
						className={`min-h-10 flex-1 border-b-2 text-sm font-medium transition-colors duration-150 ${
							role === i
								? "border-[#EA580C] bg-zinc-900 text-white"
								: "border-transparent text-zinc-300 hover:bg-zinc-900"
						}`}
					>
						{r}
					</button>
				))}
			</div>
			<div
				role="tabpanel"
				id="demo-panel"
				aria-labelledby={`tab-${ROLES[role]}`}
				className="mt-2"
			>
				<DemoRow label="Email" value={email} />
				<DemoRow label="Password" value={PASSWORD} />
			</div>
			<a
				href={DEMO_URL}
				className={`${btn} mt-5 min-h-10 border border-zinc-700 text-zinc-200 hover:bg-zinc-800`}
			>
				Buka app-kasir.agprastyo.com
				<ArrowUpRight size={14} aria-hidden="true" />
			</a>
		</div>
	);
}

function CliBlock({ title, lines }: { title: string; lines: string[] }) {
	return (
		<div className="mt-4 first:mt-0">
			<h3 className="text-sm font-semibold">{title}</h3>
			<section
				// biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region must be keyboard reachable
				tabIndex={0}
				aria-label={`Perintah ${title}`}
				className="mt-2 overflow-x-auto border border-zinc-800 bg-zinc-950 p-4"
			>
				<pre className="font-mono text-xs leading-relaxed text-[#F4F4F5]">
					{lines.map((c) => (
						<span
							key={c}
							className={`block ${c.startsWith("#") ? "text-zinc-400" : ""}`}
						>
							{c.startsWith("#") ? null : (
								<span className="select-none text-zinc-400">$ </span>
							)}
							{c}
						</span>
					))}
				</pre>
			</section>
		</div>
	);
}

function SelfHost() {
	return (
		<div className="min-w-0 px-4 py-8 sm:px-6 lg:py-12">
			<div className="flex items-center justify-between gap-3">
				<h2 className="text-sm font-semibold">Self-host</h2>
				<button
					type="button"
					onClick={() =>
						copyText([...CLI_SETUP, ...CLI_DEPLOY].join("\n"), "Perintah")
					}
					aria-label="Salin semua perintah"
					className={darkCopy}
				>
					<Copy size={14} aria-hidden="true" />
					Salin
				</button>
			</div>
			<CliBlock title="Setup" lines={CLI_SETUP} />
			<CliBlock title="Deploy" lines={CLI_DEPLOY} />
			<a
				href={DEPLOY_URL}
				className={`${btn} mt-5 min-h-10 border border-zinc-700 text-zinc-200 hover:bg-zinc-800`}
			>
				Deploy to Cloudflare
				<ArrowUpRight size={14} aria-hidden="true" />
			</a>
		</div>
	);
}

function TechBand() {
	return (
		<section className="on-dark bg-[#0B0B0C] text-[#F4F4F5]">
			<dl className="grid grid-cols-1 border-b border-zinc-800 sm:grid-cols-2 lg:grid-cols-3">
				{ARCH.map(([k, v]) => (
					<div
						key={k}
						className="flex flex-col gap-1 border-b border-zinc-800 px-4 py-4 last:border-b-0 sm:border-r sm:px-6 sm:[&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:[&:nth-child(3n)]:border-r-0"
					>
						<dt className="font-mono text-sm font-semibold">{k}</dt>
						<dd className="text-sm text-zinc-300">{v}</dd>
					</div>
				))}
			</dl>
			<div
				id="self-host"
				className="grid scroll-mt-14 grid-cols-[minmax(0,1fr)] divide-y divide-zinc-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0"
			>
				<div className="min-w-0">
					<Tabs />
				</div>
				<SelfHost />
			</div>
		</section>
	);
}

function Footer() {
	return (
		<footer className="on-dark flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-zinc-800 bg-[#0B0B0C] px-4 py-4 text-sm text-zinc-300 sm:px-6">
			<span className="font-semibold text-[#F4F4F5]">POS Kasir</span>
			<span className="font-mono">kasir.agprastyo.com</span>
			<span className="flex gap-5">
				<a
					href={DEMO_URL}
					className="inline-flex min-h-6 items-center hover:text-white hover:underline"
				>
					Live Demo
				</a>
				<a
					href={REPO_URL}
					className="inline-flex min-h-6 items-center hover:text-white hover:underline"
				>
					GitHub
				</a>
			</span>
		</footer>
	);
}

export default function App() {
	return (
		<>
			<TopBar />
			<main>
				<Hero />
				<SpecStrip />
				<TechBand />
			</main>
			<Footer />
			<Toaster
				position="bottom-right"
				toastOptions={{
					style: {
						borderRadius: 0,
						boxShadow: "none",
						border: "1px solid #09090b",
					},
				}}
			/>
		</>
	);
}
