import { type Legal, legalEn, legalId } from "./legal.ts";

export type Lang = "id" | "en";

type Titled = { title: string; body: string };

const VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";

export interface Dict {
	htmlLang: string;
	meta: { title: string; description: string };
	nav: {
		tagline: string;
		preview: string;
		selfHost: string;
		pricing: string;
		faq: string;
		repo: string;
		demo: string;
		themeToDark: string;
		themeToLight: string;
		langLabel: string;
		menu: string;
		closeMenu: string;
	};
	hero: { title: string; lead: string; demo: string; selfHost: string };
	workbench: {
		title: string;
		sample: string;
		reset: string;
		add: string;
		reduce: string;
		count: string;
		empty: string;
		payLabel: string;
		methods: string[];
		total: string;
		thanks: string;
		print: string;
		printed: string;
		printEmpty: string;
		shop: string;
		cashier: string;
		items: { name: string; cat: string; price: number }[];
	};
	showcase: {
		title: string;
		lead: string;
		tablistLabel: string;
		screens: {
			id: string;
			tab: string;
			caption: string;
			src: string;
		}[];
	};
	benefits: { title: string; lead: string; demo: string; items: Titled[] };
	cloudflare: Titled[];
	pricing: {
		title: string;
		name: string;
		price: string;
		body: string;
		items: string[];
		note: string;
		demo: string;
		selfHost: string;
	};
	faq: { title: string; items: { q: string; a: string }[] };
	demo: {
		title: string;
		tablistLabel: string;
		email: string;
		password: string;
		copy: string;
		copied: string;
		copyFailed: string;
		open: string;
	};
	selfHost: {
		title: string;
		lead: string;
		steps: string[];
		button: string;
		guide: string;
		cliToggle: string;
		stackToggle: string;
		copyAll: string;
		commands: string;
		setupTitle: string;
		deployTitle: string;
		setup: string[];
		deploy: string[];
		stack: { name: string; body: string }[];
	};
	cta: {
		title: string;
		body: string;
		demo: string;
		deploy: string;
		repo: string;
	};
	notFound: { title: string; body: string; home: string };
	footer: {
		version: string;
		business: string;
		contact: string;
		email: string;
		privacy: string;
		terms: string;
		legalLabel: string;
		madeBy: string;
	};
	legal: Legal;
}

const ITEMS_ID = [
	{ name: "Kopi Susu", cat: "Minuman", price: 18000 },
	{ name: "Americano", cat: "Minuman", price: 15000 },
	{ name: "Roti Bakar", cat: "Makanan", price: 22000 },
	{ name: "Croissant", cat: "Makanan", price: 20000 },
	{ name: "Nasi Goreng", cat: "Makanan", price: 28000 },
	{ name: "Teh Tarik", cat: "Minuman", price: 12000 },
];

const ITEMS_EN = ITEMS_ID.map((x) => ({
	...x,
	cat: x.cat === "Minuman" ? "Drinks" : "Food",
}));

const SETUP_CLI = [
	"git clone https://github.com/agpprastyo/lokakas.git",
	"cd lokakas && bun install",
	"cd api && npx wrangler login",
	"npx wrangler d1 create pos_kasir_db",
	"npx wrangler kv namespace create KV",
	"npx wrangler r2 bucket create pos-kasir-assets",
];

const DEPLOY_CLI = [
	"npx wrangler secret put BETTER_AUTH_SECRET",
	"bun run db:migrate:remote",
	"bun run db:seed:remote",
	"bun run deploy",
	"node scripts/create-admin.mjs --email EMAIL --password PASSWORD --remote",
];

const STACK_NAMES = [
	"Workers + Hono",
	"Cloudflare D1",
	"Cloudflare R2",
	"Better Auth",
	"Midtrans",
	"Web Bluetooth",
];

const mkStack = (bodies: string[]) =>
	STACK_NAMES.map((name, i) => ({ name, body: bodies[i] }));

const SCREEN_IDS = ["pos", "dashboard", "products"] as const;
const mkScreens = (rows: [string, string][]) =>
	SCREEN_IDS.map((id, i) => ({
		id,
		tab: rows[i][0],
		caption: rows[i][1],
		src: `/preview-${id}.webp`,
	}));

const id: Dict = {
	htmlLang: "id",
	meta: {
		title: "LokaKas — Kasir UMKM, Gratis & Self-Host di Cloudflare",
		description:
			"Kasir harian untuk UMKM, mudah dipasang sendiri di Cloudflare Free Tier. Pesanan, stok otomatis, QRIS, laporan, dan struk Bluetooth.",
	},
	nav: {
		tagline: "Kasir UMKM · Gratis & Self-Host di Cloudflare",
		preview: "Tampilan",
		selfHost: "Self-host",
		pricing: "Harga",
		faq: "FAQ",
		repo: "GitHub",
		demo: "Demo",
		themeToDark: "Gelap",
		themeToLight: "Terang",
		langLabel: "Bahasa",
		menu: "Menu",
		closeMenu: "Tutup",
	},
	hero: {
		title: "Kasir harian untuk UMKM, mudah dipasang sendiri di Cloudflare.",
		lead: "Catat pesanan, potong stok otomatis, terima Tunai atau QRIS, dan cetak struk Bluetooth dari browser. Gratis tanpa langganan di akun Cloudflare Anda.",
		demo: "Buka demo",
		selfHost: "Pasang di Cloudflare",
	},
	workbench: {
		title: "Coba keypad kasir",
		sample: "Simulasi kasir",
		reset: "Reset",
		add: "Tambah",
		reduce: "Kurangi",
		count: "jumlah",
		empty: "Belum ada item. Pilih menu.",
		payLabel: "Metode bayar",
		methods: ["Tunai", "QRIS"],
		total: "Total",
		thanks: "Terima kasih. Simpan struk ini.",
		print: "Cetak struk 58 mm (simulasi)",
		printed: "Struk terkirim ke printer 58 mm (simulasi).",
		printEmpty: "Struk kosong. Tambah produk dulu.",
		shop: "Kedai Kopi Nalar",
		cashier: "Kasir",
		items: ITEMS_ID,
	},
	showcase: {
		title: "Tampilan aplikasi web",
		lead: "Satu aplikasi web ringan untuk laptop, tablet, dan HP kasir.",
		tablistLabel: "Tampilan aplikasi",
		screens: mkScreens([
			[
				"Kasir Harian",
				"Pilih kategori, ketuk menu, makan di tempat atau bawa pulang, lalu bayar.",
			],
			[
				"Ringkasan & Laporan",
				"Pantau omzet harian, grafik tren 7 hari, dan produk terlaris.",
			],
			[
				"Produk & Stok",
				"Atur harga, kategori, CSV, serta penanda stok menipis otomatis.",
			],
		]),
	},
	benefits: {
		title: "Untuk operasional toko harian",
		lead: "Kasir cepat melayani, pemilik pegang kendali stok dan laba.",
		demo: "Coba demo",
		items: [
			{
				title: "Catat pesanan cepat",
				body: "Pilih produk, makan di tempat atau bawa pulang, lalu bayar.",
			},
			{
				title: "Stok berkurang otomatis",
				body: "Tiap transaksi memotong stok, menolak minus, dan menandai stok tipis.",
			},
			{
				title: "Tunai, transfer, debit, QRIS",
				body: "Kembalian tunai otomatis. QRIS aktif bila terhubung ke Midtrans.",
			},
			{
				title: "Laporan omzet & laba",
				body: "Pantau pendapatan, menu terlaris, dan laba harian dengan ekspor CSV.",
			},
			{
				title: "Akses sesuai peran",
				body: "Admin, manager, dan kasir terpisah. Kasir tidak bisa ubah harga atau laporan.",
			},
			{
				title: "Cetak struk Bluetooth",
				body: "Cetak ke printer thermal 58 mm langsung dari Chrome atau Edge.",
			},
		],
	},
	cloudflare: [
		{
			title: "Gratis di Cloudflare",
			body: "Tanpa sewa VPS atau langganan. Cukup akun Cloudflare Free Tier.",
		},
		{
			title: "Pasang dalam menit",
			body: "Tersedia tombol 1-klik Deploy to Cloudflare dan panduan singkat.",
		},
		{
			title: "Data milik toko",
			body: "Pesanan, stok, dan foto tersimpan di akun Anda dan bisa ekspor CSV.",
		},
		{
			title: "Jalan di browser",
			body: "Buka di laptop, tablet, atau HP; antar kasir tersinkron otomatis.",
		},
	],
	pricing: {
		title: "Harga",
		name: "LokaKas Community Edition",
		price: "Gratis",
		body: "Open-source (MIT) dan mudah dipasang sendiri di akun Cloudflare Anda.",
		items: [
			"Semua fitur kasir: pesanan, stok, shift, laporan, dan cetak struk",
			"Jalan di Cloudflare Free Tier tanpa kelola server",
			"Kode terbuka di GitHub, data tetap milik toko Anda",
			"QRIS opsional lewat akun Midtrans sendiri",
		],
		note: "Biaya pemakaian di atas kuota gratis Cloudflare atau Midtrans ditagih penyedia masing-masing.",
		demo: "Buka demo",
		selfHost: "Pasang di Cloudflare",
	},
	faq: {
		title: "Pertanyaan umum",
		items: [
			{
				q: "Apakah benar-benar gratis?",
				a: "Ya, lisensi MIT tanpa biaya langganan. Kuota Cloudflare Free Tier umumnya cukup untuk operasional toko kecil.",
			},
			{
				q: "Apakah perlu sewa server sendiri?",
				a: "Tidak. Semua berjalan di stack Cloudflare (Workers, D1, KV, R2) lewat tombol Deploy to Cloudflare.",
			},
			{
				q: "Printer apa yang didukung?",
				a: "Printer thermal Bluetooth 58 mm (ESC/POS) langsung dari Chrome atau Edge.",
			},
			{
				q: "Apakah wajib pakai Midtrans?",
				a: "Tidak. Tunai, transfer, dan debit langsung siap. Midtrans hanya untuk QRIS otomatis.",
			},
			{
				q: "Apakah stok aman saat ramai?",
				a: "Aman. Pesanan dan stok diproses atomik agar stok tidak minus dan pesanan ganda dicegah.",
			},
		],
	},
	demo: {
		title: "Coba akun demo",
		tablistLabel: "Peran akun demo",
		email: "Email",
		password: "Kata sandi",
		copy: "Salin",
		copied: "Disalin",
		copyFailed: "Gagal menyalin",
		open: "Buka aplikasi demo",
	},
	selfHost: {
		title: "Pasang sendiri di Cloudflare",
		lead: "Mudah di-self-host di stack Cloudflare tanpa sewa VPS.",
		steps: [
			"Siapkan akun Cloudflare gratis dan GitHub.",
			"Klik Deploy to Cloudflare atau jalankan CLI.",
			"Buat akun admin toko, lalu mulai jualan.",
		],
		button: "Deploy to Cloudflare",
		guide: "Panduan lengkap",
		cliToggle: "Pasang lewat terminal (CLI)",
		stackToggle: "Spesifikasi Cloudflare Stack",
		copyAll: "Salin perintah",
		commands: "Perintah",
		setupTitle: "1. Siapkan resource",
		deployTitle: "2. Migrasi & deploy",
		setup: SETUP_CLI,
		deploy: DEPLOY_CLI,
		stack: mkStack([
			"API serverless tanpa VPS",
			"Database SQLite transaksional",
			"Penyimpanan foto produk",
			"Login & 3 peran akses",
			"QRIS opsional",
			"Cetak struk 58 mm",
		]),
	},
	cta: {
		title: "Siap dicoba untuk toko Anda",
		body: "Coba demo publik atau pasang gratis di akun Cloudflare Anda.",
		demo: "Buka demo",
		deploy: "Deploy to Cloudflare",
		repo: "Lihat di GitHub",
	},
	notFound: {
		title: "Halaman tidak ditemukan",
		body: "Alamat ini tidak ada di lokakas.id.",
		home: "Kembali ke beranda",
	},
	footer: {
		version: `LokaKas ${VERSION}`,
		business: "LokaKas",
		contact: "Kontak",
		email: "support@lokakas.id",
		privacy: "Kebijakan Privasi",
		terms: "Syarat & Ketentuan",
		legalLabel: "Informasi hukum",
		madeBy: "Dibuat oleh",
	},
	legal: legalId,
};

const en: Dict = {
	htmlLang: "en",
	meta: {
		title: "LokaKas — Free Small-Shop POS, Self-Host on Cloudflare",
		description:
			"Daily POS for small shops, easy to self-host on Cloudflare Free Tier. Orders, stock, QRIS, reports, and Bluetooth receipts.",
	},
	nav: {
		tagline: "Small Shop POS · Free & Self-Host on Cloudflare",
		preview: "Preview",
		selfHost: "Self-host",
		pricing: "Pricing",
		faq: "FAQ",
		repo: "GitHub",
		demo: "Demo",
		themeToDark: "Dark",
		themeToLight: "Light",
		langLabel: "Language",
		menu: "Menu",
		closeMenu: "Close",
	},
	hero: {
		title:
			"Daily point of sale for small shops, easy to self-host on Cloudflare.",
		lead: "Record orders, update stock automatically, accept Cash or QRIS, and print Bluetooth receipts in the browser. Free on your own Cloudflare account.",
		demo: "Open demo",
		selfHost: "Self-host on Cloudflare",
	},
	workbench: {
		title: "Try the cashier keypad",
		sample: "Cashier sample",
		reset: "Reset",
		add: "Add",
		reduce: "Remove",
		count: "quantity",
		empty: "No items yet. Pick a menu item.",
		payLabel: "Payment method",
		methods: ["Cash", "QRIS"],
		total: "Total",
		thanks: "Thank you. Keep this receipt.",
		print: "Print 58 mm receipt (simulated)",
		printed: "Receipt sent to the 58 mm printer (simulated).",
		printEmpty: "Receipt is empty. Add a product first.",
		shop: "Kopi Nalar Cafe",
		cashier: "Cashier",
		items: ITEMS_EN,
	},
	showcase: {
		title: "Inside the web app",
		lead: "One lightweight web app for laptops, tablets, and phones.",
		tablistLabel: "App preview",
		screens: mkScreens([
			[
				"Daily Cashier",
				"Filter categories, tap items, dine-in or take-away, and take payment.",
			],
			[
				"Summary & Reports",
				"Track daily revenue, 7-day sales trends, and top-selling items.",
			],
			[
				"Products & Stock",
				"Manage prices, categories, CSV, and low-stock indicators.",
			],
		]),
	},
	benefits: {
		title: "Built for daily shop operations",
		lead: "Fast for cashiers, clear stock and profit control for owners.",
		demo: "Try the demo",
		items: [
			{
				title: "Fast order entry",
				body: "Pick items, dine-in or take-away, then complete payment.",
			},
			{
				title: "Automatic stock tracking",
				body: "Sales deduct stock, block negatives, and flag low items.",
			},
			{
				title: "Cash, transfer, debit, QRIS",
				body: "Auto cash change. Enable dynamic QRIS with Midtrans.",
			},
			{
				title: "Sales & profit reports",
				body: "Track revenue, best-sellers, and daily profit with CSV export.",
			},
			{
				title: "Role-based access",
				body: "Admin, manager, and cashier roles keep prices and reports protected.",
			},
			{
				title: "Bluetooth receipts",
				body: "Print to 58 mm thermal printers straight from Chrome or Edge.",
			},
		],
	},
	cloudflare: [
		{
			title: "Free on Cloudflare",
			body: "No VPS or monthly fee. Runs on Cloudflare Free Tier.",
		},
		{
			title: "Deploy in minutes",
			body: "One-click Deploy to Cloudflare plus a short setup guide.",
		},
		{
			title: "You own your data",
			body: "Orders, stock, and photos stay in your account with CSV export.",
		},
		{
			title: "Runs in any browser",
			body: "Use laptops, tablets, or phones; cashiers sync automatically.",
		},
	],
	pricing: {
		title: "Pricing",
		name: "LokaKas Community Edition",
		price: "Free",
		body: "Open-source (MIT) and easy to self-host on your own Cloudflare account.",
		items: [
			"All POS features: orders, stock, shifts, reports, and receipt printing",
			"Runs on Cloudflare Free Tier with no servers to manage",
			"Open-source on GitHub; shop data stays in your account",
			"Optional QRIS through your own Midtrans account",
		],
		note: "Usage above Cloudflare free limits or Midtrans fees are billed by each provider.",
		demo: "Open demo",
		selfHost: "Self-host on Cloudflare",
	},
	faq: {
		title: "Frequently asked questions",
		items: [
			{
				q: "Is it really free?",
				a: "Yes, MIT open-source with no subscription. Cloudflare Free Tier usually covers small-shop traffic.",
			},
			{
				q: "Do I need my own server?",
				a: "No. Everything runs on Cloudflare (Workers, D1, KV, R2) via Deploy to Cloudflare.",
			},
			{
				q: "Which printers are supported?",
				a: "58 mm Bluetooth thermal printers (ESC/POS) directly from Chrome or Edge.",
			},
			{
				q: "Is Midtrans required?",
				a: "No. Cash, bank transfer, and debit work immediately. Midtrans is only for QRIS.",
			},
			{
				q: "Is stock safe during rush hours?",
				a: "Yes. Orders and stock update atomically so stock never goes negative and duplicates are blocked.",
			},
		],
	},
	demo: {
		title: "Try demo accounts",
		tablistLabel: "Demo account role",
		email: "Email",
		password: "Password",
		copy: "Copy",
		copied: "Copied",
		copyFailed: "Copy failed",
		open: "Open demo app",
	},
	selfHost: {
		title: "Self-host on Cloudflare",
		lead: "Built to self-host cleanly on Cloudflare with zero VPS.",
		steps: [
			"Prepare a free Cloudflare account and GitHub.",
			"Click Deploy to Cloudflare or run the CLI.",
			"Create your shop admin user and start selling.",
		],
		button: "Deploy to Cloudflare",
		guide: "Full guide",
		cliToggle: "Deploy via terminal (CLI)",
		stackToggle: "Cloudflare Stack specs",
		copyAll: "Copy commands",
		commands: "Commands",
		setupTitle: "1. Create resources",
		deployTitle: "2. Migrate & deploy",
		setup: SETUP_CLI,
		deploy: DEPLOY_CLI,
		stack: mkStack([
			"Serverless API, zero VPS",
			"Transactional SQLite DB",
			"Product photo storage",
			"Login & 3 access roles",
			"Optional QRIS",
			"58 mm thermal receipts",
		]),
	},
	cta: {
		title: "Ready for your shop",
		body: "Try the public demo or deploy free on your Cloudflare account.",
		demo: "Open demo",
		deploy: "Deploy to Cloudflare",
		repo: "View on GitHub",
	},
	notFound: {
		title: "Page not found",
		body: "This address does not exist on lokakas.id.",
		home: "Back to home",
	},
	footer: {
		version: `LokaKas ${VERSION}`,
		business: "LokaKas",
		contact: "Contact",
		email: "support@lokakas.id",
		privacy: "Privacy Policy",
		terms: "Terms & Conditions",
		legalLabel: "Legal",
		madeBy: "Built by",
	},
	legal: legalEn,
};

export const dict: Record<Lang, Dict> = { id, en };
