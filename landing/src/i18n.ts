import { type Legal, legalEn, legalId } from "./legal.ts";

export type Lang = "id" | "en";

type Titled = { title: string; body: string };

const VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";

export interface Dict {
	htmlLang: string;
	meta: { title: string; description: string };
	nav: {
		tagline: string;
		faq: string;
		repo: string;
		demo: string;
		themeToDark: string;
		themeToLight: string;
		langLabel: string;
		pricing: string;
		menu: string;
		closeMenu: string;
	};
	hero: { title: string; lead: string; demo: string; repo: string };
	workbench: {
		title: string;
		sample: string;
		reset: string;
		add: string;
		reduce: string;
		count: string;
		empty: string;
		total: string;
		thanks: string;
		print: string;
		printed: string;
		printEmpty: string;
		shop: string;
		cashier: string;
		items: { name: string; price: number }[];
	};
	benefits: { title: string; lead: string; demo: string; items: Titled[] };
	specs: Titled[];
	tech: { name: string; body: string }[];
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
		copyAll: string;
		commands: string;
		setupTitle: string;
		deployTitle: string;
		setup: string[];
		deploy: string[];
		button: string;
	};
	faq: { title: string; items: { q: string; a: string }[] };
	cta: {
		title: string;
		body: string;
		demo: string;
		repo: string;
		selfHost: string;
	};
	pricing: {
		title: string;
		name: string;
		price: string;
		body: string;
		items: string[];
		note: string;
		repo: string;
		selfHost: string;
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

const id: Dict = {
	htmlLang: "id",
	meta: {
		title: "LokaKas — Kasir untuk UMKM di Cloudflare Workers",
		description:
			"LokaKas: sistem kasir untuk UMKM. Hono di Cloudflare Workers, D1, Better Auth, R2, dan Midtrans.",
	},
	nav: {
		tagline: "Cloudflare Workers · D1 · Web Bluetooth",
		faq: "FAQ",
		repo: "GitHub",
		demo: "Demo",
		themeToDark: "Gelap",
		themeToLight: "Terang",
		langLabel: "Bahasa",
		pricing: "Harga",
		menu: "Menu",
		closeMenu: "Tutup",
	},
	hero: {
		title: "Kasir yang berjalan di edge, dari pesanan sampai settlement.",
		lead: "LokaKas menangani checkout, shift, stok, dan pembayaran untuk toko kecil. API berjalan di Cloudflare Workers dengan Hono. Data di D1, foto produk di R2.",
		demo: "Buka demo",
		repo: "Lihat kode",
	},
	workbench: {
		title: "Keypad produk",
		sample: "Data contoh",
		reset: "Reset",
		add: "Tambah",
		reduce: "Kurangi",
		count: "jumlah",
		empty: "Belum ada item. Pilih produk.",
		total: "Total",
		thanks: "Terima kasih. Simpan struk ini.",
		print: "Cetak struk 58 mm (simulasi)",
		printed: "Struk terkirim ke printer 58 mm (simulasi).",
		printEmpty: "Struk kosong. Tambah item dulu.",
		shop: "Kedai Contoh",
		cashier: "Kasir",
		items: [
			{ name: "Kopi Susu", price: 18000 },
			{ name: "Americano", price: 15000 },
			{ name: "Roti Bakar", price: 22000 },
			{ name: "Croissant", price: 20000 },
			{ name: "Nasi Goreng", price: 28000 },
			{ name: "Teh Tarik", price: 12000 },
		],
	},
	benefits: {
		title: "Untuk pemilik toko dan kasir",
		lead: "Yang bisa dikerjakan LokaKas di toko Anda sehari-hari.",
		demo: "Coba demo",
		items: [
			{
				title: "Catat penjualan",
				body: "Pilih produk, tentukan pesanan makan di tempat atau bawa pulang, lalu bayar. Pelanggan bisa dicatat di pesanan.",
			},
			{
				title: "Stok berkurang sendiri",
				body: "Setiap penjualan mengurangi stok. Stok tidak bisa jadi minus, dan produk yang hampir habis bisa dilihat.",
			},
			{
				title: "Tunai, transfer, debit, QRIS",
				body: "Terima pembayaran tunai, transfer bank, atau debit. QRIS tersedia bila toko memakai Midtrans. Kembalian tunai dihitung otomatis.",
			},
			{
				title: "Laporan penjualan",
				body: "Pemilik dan manager melihat pendapatan, produk terlaris, dan laba. Laporan penjualan bisa diunduh sebagai CSV.",
			},
			{
				title: "Kasir dengan peran berbeda",
				body: "Admin, manager, dan kasir punya akses sendiri. Kasir tidak bisa membuka laporan atau mengubah produk.",
			},
			{
				title: "Cetak struk",
				body: "Struk dicetak ke printer thermal Bluetooth 58 mm lewat browser Chrome atau Edge.",
			},
		],
	},
	specs: [
		{
			title: "Printer Web Bluetooth",
			body: "Struk dicetak lewat Web Bluetooth (ESC/POS, 58 mm) di browser yang mendukungnya, misalnya Chrome atau Edge.",
		},
		{
			title: "Sinkronisasi antar kasir",
			body: "Daftar dan detail pesanan disegarkan berkala lewat polling HTTP saat tab aktif dan daring.",
		},
		{
			title: "Data di D1, foto di R2",
			body: "Pesanan, item, dan riwayat stok ditulis dalam satu batch D1; trigger menolak stok negatif. Foto produk disimpan di R2.",
		},
		{
			title: "Tiga peran",
			body: "Admin, manager, dan cashier dengan hak akses bertingkat. Laporan penjualan dengan ekspor CSV ada di sisi pemilik (manager, admin).",
		},
	],
	tech: [
		{ name: "Hono / Workers", body: "API dan routing" },
		{ name: "D1", body: "Data dalam SQLite" },
		{ name: "Better Auth", body: "Sesi dan peran" },
		{ name: "R2", body: "Foto produk" },
		{ name: "HTTP Polling", body: "Sinkronisasi pesanan" },
		{ name: "Midtrans", body: "Pembayaran daring, webhook SHA-512" },
		{ name: "Web Bluetooth", body: "Printer thermal 58 mm" },
	],
	demo: {
		title: "Akun demo",
		tablistLabel: "Peran akun demo",
		email: "Email",
		password: "Kata sandi",
		copy: "Salin",
		copied: "Disalin",
		copyFailed: "Gagal menyalin",
		open: "Buka aplikasi",
	},
	selfHost: {
		title: "Self-host",
		copyAll: "Salin semua perintah",
		commands: "Perintah",
		setupTitle: "Setup",
		deployTitle: "Deploy",
		setup: [
			"git clone https://github.com/agpprastyo/POS-kasir.git",
			"cd POS-kasir && bun install",
			"cd api && npx wrangler login",
			"npx wrangler d1 create pos_kasir_db",
			"npx wrangler kv namespace create KV",
			"npx wrangler r2 bucket create pos-kasir-assets",
			"# salin database_id (D1) dan id (KV) ke api/wrangler.jsonc",
		],
		deploy: [
			"npx wrangler secret put BETTER_AUTH_SECRET",
			"# opsional, untuk Midtrans Snap:",
			"npx wrangler secret put MIDTRANS_SERVER_KEY",
			"bun run db:migrate:remote",
			"bun run db:seed:remote",
			"bun run deploy",
			"node scripts/create-admin.mjs --email EMAIL --password PASSWORD --remote",
		],
		button: "Deploy to Cloudflare",
	},
	faq: {
		title: "FAQ arsitektur",
		items: [
			{
				q: "Apa stack-nya?",
				a: "Hono di Cloudflare Workers, D1 (SQLite) untuk data, Better Auth untuk sesi, R2 untuk foto produk, dan Midtrans untuk pembayaran daring.",
			},
			{
				q: "Bagaimana mencegah oversell saat checkout bersamaan?",
				a: "Batch D1 berjalan sebagai satu transaksi. Trigger pada kolom stok menolak nilai negatif dan membatalkan seluruh batch. Idempotency-Key mencegah pesanan ganda: kunci diklaim di D1 dengan claim token dan hash body, jadi kirim ulang dengan kunci dan body yang sama mengembalikan respons tersimpan. Kunci sama dengan body berbeda ditolak 422. Keduanya diuji.",
			},
			{
				q: "Bagaimana webhook Midtrans diamankan?",
				a: "Signature SHA-512 dihitung dari order_id, status_code, gross_amount, dan server key, lalu dibandingkan dengan perbandingan waktu-konstan. Jumlah harus cocok dengan total pesanan.",
			},
			{
				q: "Perlu server sendiri?",
				a: "Tidak. API berjalan di Cloudflare Workers. Kode ada di GitHub dan dapat dipasang di akun Cloudflare sendiri.",
			},
			{
				q: "Printer apa yang didukung?",
				a: "Printer thermal Bluetooth lewat Web Bluetooth. Fitur ini butuh browser yang mendukungnya, misalnya Chrome atau Edge. Struk dibuat dengan perintah ESC/POS untuk kertas 58 mm.",
			},
			{
				q: "Seberapa matang?",
				a: "Sudah dipakai untuk alur kasir harian. Anggaran performa dan benchmark ada di repositori GitHub.",
			},
		],
	},
	cta: {
		title: "Coba sekarang",
		body: "Buka demo atau baca kodenya.",
		demo: "Buka demo",
		repo: "Lihat di GitHub",
		selfHost: "Self-host",
	},
	pricing: {
		title: "Harga",
		name: "LokaKas Community Edition",
		price: "Gratis",
		body: "Open-source (lisensi MIT) dan bisa dipasang sendiri (self-host) di akun Cloudflare Anda. Tidak ada biaya lisensi atau langganan dari LokaKas.",
		items: [
			"Semua fitur kasir: pesanan, stok, shift, laporan, dan cetak struk",
			"Kode sumber terbuka di GitHub",
			"Berjalan di Cloudflare Free Tier (batas dan biaya Cloudflare berlaku)",
			"QRIS dan pembayaran daring lewat Midtrans bila Anda mendaftar sendiri",
		],
		note: "Saat ini hanya edisi ini yang tersedia. Biaya Cloudflare dan Midtrans ditagih langsung oleh masing-masing penyedia.",
		repo: "Lihat kode",
		selfHost: "Panduan self-host",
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
		title: "LokaKas — Point of sale for small shops on Cloudflare Workers",
		description:
			"LokaKas: a point of sale for small shops. Hono on Cloudflare Workers, D1, Better Auth, R2, and Midtrans.",
	},
	nav: {
		tagline: "Cloudflare Workers · D1 · Web Bluetooth",
		faq: "FAQ",
		repo: "GitHub",
		demo: "Demo",
		themeToDark: "Dark",
		themeToLight: "Light",
		langLabel: "Language",
		pricing: "Pricing",
		menu: "Menu",
		closeMenu: "Close",
	},
	hero: {
		title: "A point of sale that runs at the edge, from order to settlement.",
		lead: "LokaKas handles checkout, shifts, stock, and payments for small shops. The API runs on Cloudflare Workers with Hono. Data lives in D1, product photos in R2.",
		demo: "Open demo",
		repo: "View code",
	},
	workbench: {
		title: "Product keypad",
		sample: "Sample data",
		reset: "Reset",
		add: "Add",
		reduce: "Remove",
		count: "quantity",
		empty: "No items yet. Pick a product.",
		total: "Total",
		thanks: "Thank you. Keep this receipt.",
		print: "Print 58 mm receipt (simulated)",
		printed: "Receipt sent to the 58 mm printer (simulated).",
		printEmpty: "Receipt is empty. Add an item first.",
		shop: "Sample Shop",
		cashier: "Cashier",
		items: [
			{ name: "Kopi Susu", price: 18000 },
			{ name: "Americano", price: 15000 },
			{ name: "Roti Bakar", price: 22000 },
			{ name: "Croissant", price: 20000 },
			{ name: "Nasi Goreng", price: 28000 },
			{ name: "Teh Tarik", price: 12000 },
		],
	},
	benefits: {
		title: "For shop owners and cashiers",
		lead: "What LokaKas does in your shop every day.",
		demo: "Try the demo",
		items: [
			{
				title: "Record sales",
				body: "Pick products, choose dine in or take away, then take payment. A customer can be added to the order.",
			},
			{
				title: "Stock goes down by itself",
				body: "Every sale lowers the stock. Stock cannot go below zero, and products running low can be listed.",
			},
			{
				title: "Cash, transfer, debit, QRIS",
				body: "Accept cash, bank transfer, or debit. QRIS is available when the shop uses Midtrans. Change for cash is worked out for you.",
			},
			{
				title: "Sales reports",
				body: "Owners and managers see revenue, best-selling products, and profit. The sales report can be downloaded as CSV.",
			},
			{
				title: "Cashiers with different roles",
				body: "Admin, manager, and cashier each get their own access. A cashier cannot open reports or change products.",
			},
			{
				title: "Print receipts",
				body: "Receipts print on a 58 mm Bluetooth thermal printer from Chrome or Edge.",
			},
		],
	},
	specs: [
		{
			title: "Web Bluetooth printer",
			body: "Receipts print over Web Bluetooth (ESC/POS, 58 mm) in a browser that supports it, such as Chrome or Edge.",
		},
		{
			title: "Sync between cashiers",
			body: "Order lists and details refresh periodically over HTTP polling while the tab is active and online.",
		},
		{
			title: "Data in D1, photos in R2",
			body: "The order, its items, and the stock history are written in one D1 batch; a trigger rejects negative stock. Product photos are stored in R2.",
		},
		{
			title: "Three roles",
			body: "Admin, manager, and cashier with tiered access. Sales reports with CSV export are on the owner side (manager, admin).",
		},
	],
	tech: [
		{ name: "Hono / Workers", body: "API and routing" },
		{ name: "D1", body: "Data in SQLite" },
		{ name: "Better Auth", body: "Sessions and roles" },
		{ name: "R2", body: "Product photos" },
		{ name: "HTTP Polling", body: "Order synchronization" },
		{ name: "Midtrans", body: "Online payment, SHA-512 webhook" },
		{ name: "Web Bluetooth", body: "58 mm thermal printer" },
	],
	demo: {
		title: "Demo accounts",
		tablistLabel: "Demo account role",
		email: "Email",
		password: "Password",
		copy: "Copy",
		copied: "Copied",
		copyFailed: "Copy failed",
		open: "Open app",
	},
	selfHost: {
		title: "Self-host",
		copyAll: "Copy all commands",
		commands: "Commands",
		setupTitle: "Setup",
		deployTitle: "Deploy",
		setup: [
			"git clone https://github.com/agpprastyo/POS-kasir.git",
			"cd POS-kasir && bun install",
			"cd api && npx wrangler login",
			"npx wrangler d1 create pos_kasir_db",
			"npx wrangler kv namespace create KV",
			"npx wrangler r2 bucket create pos-kasir-assets",
			"# copy database_id (D1) and id (KV) into api/wrangler.jsonc",
		],
		deploy: [
			"npx wrangler secret put BETTER_AUTH_SECRET",
			"# optional, for Midtrans Snap:",
			"npx wrangler secret put MIDTRANS_SERVER_KEY",
			"bun run db:migrate:remote",
			"bun run db:seed:remote",
			"bun run deploy",
			"node scripts/create-admin.mjs --email EMAIL --password PASSWORD --remote",
		],
		button: "Deploy to Cloudflare",
	},
	faq: {
		title: "Architecture FAQ",
		items: [
			{
				q: "What is the stack?",
				a: "Hono on Cloudflare Workers, D1 (SQLite) for data, Better Auth for sessions, R2 for product photos, and Midtrans for online payment.",
			},
			{
				q: "How is overselling prevented on concurrent checkout?",
				a: "The D1 batch runs as one transaction. A trigger on the stock column rejects negative values and rolls back the whole batch. Idempotency-Key prevents duplicate orders: the key is claimed in D1 with a claim token and a hash of the body, so a retry with the same key and body returns the stored response. The same key with a different body is rejected with 422. Both are tested.",
			},
			{
				q: "How is the Midtrans webhook secured?",
				a: "A SHA-512 signature is computed from order_id, status_code, gross_amount, and the server key, then compared in constant time. The amount must match the order total.",
			},
			{
				q: "Do I need my own server?",
				a: "No. The API runs on Cloudflare Workers. The code is on GitHub and can be deployed to your own Cloudflare account.",
			},
			{
				q: "Which printers are supported?",
				a: "Bluetooth thermal printers through Web Bluetooth. This needs a browser that supports it, such as Chrome or Edge. Receipts are built with ESC/POS commands for 58 mm paper.",
			},
			{
				q: "How mature is it?",
				a: "It covers the daily checkout flow. The performance budget and benchmarks are in the GitHub repository.",
			},
		],
	},
	cta: {
		title: "Try it now",
		body: "Open the demo or read the code.",
		demo: "Open demo",
		repo: "View on GitHub",
		selfHost: "Self-host",
	},
	pricing: {
		title: "Pricing",
		name: "LokaKas Community Edition",
		price: "Free",
		body: "Open-source (MIT license) and self-hostable on your own Cloudflare account. LokaKas charges no license or subscription fee.",
		items: [
			"All point of sale features: orders, stock, shifts, reports, and receipt printing",
			"Source code is open on GitHub",
			"Runs on the Cloudflare Free Tier (Cloudflare limits and fees apply)",
			"QRIS and online payment through Midtrans if you register with them yourself",
		],
		note: "This is the only edition available today. Cloudflare and Midtrans fees are billed directly by each provider.",
		repo: "View code",
		selfHost: "Self-host guide",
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
