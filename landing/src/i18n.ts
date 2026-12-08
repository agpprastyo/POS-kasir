export type Lang = "id" | "en";

type Titled = { title: string; body: string };

export interface Dict {
	htmlLang: string;
	meta: { title: string; description: string };
	nav: {
		tagline: string;
		repo: string;
		demo: string;
		themeToDark: string;
		themeToLight: string;
		langLabel: string;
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
	specs: Titled[];
	tech: { name: string; body: string }[];
	cta: { title: string; body: string; demo: string; repo: string };
	footer: { version: string };
}

const id: Dict = {
	htmlLang: "id",
	meta: {
		title: "POS Kasir — Kasir untuk UMKM di Cloudflare Workers",
		description:
			"POS Kasir v0.1.0: sistem kasir untuk UMKM. Hono di Cloudflare Workers, D1, Better Auth, Durable Object untuk WebSocket, R2, dan Midtrans.",
	},
	nav: {
		tagline: "Cloudflare Workers · D1 · Web Bluetooth",
		repo: "GitHub",
		demo: "Demo",
		themeToDark: "Gelap",
		themeToLight: "Terang",
		langLabel: "Bahasa",
	},
	hero: {
		title: "Kasir yang berjalan di edge, dari pesanan sampai settlement.",
		lead: "POS Kasir menangani checkout, shift, stok, dan pembayaran untuk toko kecil. API berjalan di Cloudflare Workers dengan Hono. Data di D1, foto produk di R2.",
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
	specs: [
		{
			title: "Printer Web Bluetooth",
			body: "Struk dicetak lewat Web Bluetooth (ESC/POS, 58 mm) di browser yang mendukungnya, misalnya Chrome atau Edge.",
		},
		{
			title: "Sinkronisasi antar kasir",
			body: "Durable Object menyiarkan event order:paid lewat WebSocket ke kasir yang terhubung.",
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
		{ name: "Durable Object", body: "WebSocket antar kasir" },
		{ name: "Midtrans", body: "Pembayaran daring, webhook SHA-512" },
		{ name: "Web Bluetooth", body: "Printer thermal 58 mm" },
	],
	cta: {
		title: "Coba sekarang",
		body: "Buka demo atau baca kodenya.",
		demo: "Buka demo",
		repo: "Lihat di GitHub",
	},
	footer: { version: "POS Kasir v0.1.0" },
};

const en: Dict = {
	htmlLang: "en",
	meta: {
		title: "POS Kasir — Point of sale for small shops on Cloudflare Workers",
		description:
			"POS Kasir v0.1.0: a point of sale for small shops. Hono on Cloudflare Workers, D1, Better Auth, Durable Object for WebSocket, R2, and Midtrans.",
	},
	nav: {
		tagline: "Cloudflare Workers · D1 · Web Bluetooth",
		repo: "GitHub",
		demo: "Demo",
		themeToDark: "Dark",
		themeToLight: "Light",
		langLabel: "Language",
	},
	hero: {
		title: "A point of sale that runs at the edge, from order to settlement.",
		lead: "POS Kasir handles checkout, shifts, stock, and payments for small shops. The API runs on Cloudflare Workers with Hono. Data lives in D1, product photos in R2.",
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
	specs: [
		{
			title: "Web Bluetooth printer",
			body: "Receipts print over Web Bluetooth (ESC/POS, 58 mm) in a browser that supports it, such as Chrome or Edge.",
		},
		{
			title: "Sync between cashiers",
			body: "A Durable Object broadcasts an order:paid event over WebSocket to connected cashiers.",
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
		{ name: "Durable Object", body: "WebSocket between cashiers" },
		{ name: "Midtrans", body: "Online payment, SHA-512 webhook" },
		{ name: "Web Bluetooth", body: "58 mm thermal printer" },
	],
	cta: {
		title: "Try it now",
		body: "Open the demo or read the code.",
		demo: "Open demo",
		repo: "View on GitHub",
	},
	footer: { version: "POS Kasir v0.1.0" },
};

export const dict: Record<Lang, Dict> = { id, en };
