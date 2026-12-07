export type Lang = "id" | "en";

type Titled = { title: string; body: string };

export interface Dict {
	htmlLang: string;
	meta: { title: string; description: string };
	nav: {
		flow: string;
		surfaces: string;
		faq: string;
		repo: string;
		demo: string;
		themeToDark: string;
		themeToLight: string;
		langLabel: string;
	};
	hero: {
		title: string;
		lead: string;
		demo: string;
		repo: string;
		stack: string;
	};
	terminal: {
		title: string;
		sample: string;
		items: { name: string; qty: number; price: number }[];
		total: string;
		method: string;
		methodValue: string;
		status: string;
		statusValue: string;
	};
	flow: { title: string; lead: string; steps: Titled[] };
	surfaces: {
		title: string;
		roles: string;
		cashier: { name: string; role: string; items: string[] };
		owner: { name: string; role: string; items: string[] };
	};
	faq: { title: string; items: { q: string; a: string }[] };
	cta: { title: string; body: string; demo: string; repo: string };
	footer: { version: string; note: string };
}

const id: Dict = {
	htmlLang: "id",
	meta: {
		title: "POS Kasir — Kasir untuk UMKM di Cloudflare Workers",
		description:
			"POS Kasir v0.1.0: sistem kasir untuk UMKM. Hono di Cloudflare Workers, D1, Better Auth, Durable Object untuk WebSocket, R2, dan Midtrans.",
	},
	nav: {
		flow: "Alur",
		surfaces: "Permukaan",
		faq: "FAQ",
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
		stack:
			"Hono · Cloudflare Workers · D1 · Better Auth · Durable Object · R2 · Midtrans",
	},
	terminal: {
		title: "kasir / checkout",
		sample: "Data contoh",
		items: [
			{ name: "Kopi Susu", qty: 2, price: 18000 },
			{ name: "Roti Bakar", qty: 1, price: 22000 },
			{ name: "Teh Tarik", qty: 1, price: 12000 },
		],
		total: "Total",
		method: "Metode",
		methodValue: "QRIS",
		status: "Status",
		statusValue: "paid",
	},
	flow: {
		title: "Dari request sampai settlement",
		lead: "Jalur satu pesanan di API. Setiap tahap bisa dibaca di kode api/src.",
		steps: [
			{
				title: "Request",
				body: "Kasir mengirim pesanan. Header Idempotency-Key wajib: kirim ulang karena jaringan putus tidak membuat pesanan ganda.",
			},
			{
				title: "Sesi dan peran",
				body: "Worker Hono memeriksa sesi Better Auth, lalu peran: admin, manager, atau cashier.",
			},
			{
				title: "Tulis ke D1",
				body: "Pesanan, item, dan riwayat stok ditulis dalam satu batch D1. Trigger database menolak stok negatif dan membatalkan seluruh batch.",
			},
			{
				title: "Pembayaran",
				body: "Tunai atau QRIS statis lewat /pay/manual. Midtrans Snap opsional, aktif bila MIDTRANS_SERVER_KEY diatur.",
			},
			{
				title: "Webhook",
				body: "Notifikasi Midtrans diverifikasi dengan signature SHA-512, dan jumlah harus sama dengan total pesanan.",
			},
			{
				title: "Settlement",
				body: "Status pesanan menjadi paid. Durable Object menyiarkan event order:paid lewat WebSocket ke kasir yang terhubung.",
			},
		],
	},
	surfaces: {
		title: "Dua permukaan: kasir dan pemilik",
		roles: "Tiga peran dengan hak akses bertingkat: admin, manager, cashier.",
		cashier: {
			name: "Kasir",
			role: "cashier",
			items: [
				"Buka dan tutup shift, catat kas masuk dan keluar.",
				"Checkout tunai, QRIS statis, atau Midtrans.",
				"Pesanan tersinkron antar kasir lewat WebSocket.",
				"Cetak struk lewat Web Bluetooth (ESC/POS, 58 mm) di browser yang mendukungnya, misalnya Chrome atau Edge.",
			],
		},
		owner: {
			name: "Pemilik",
			role: "manager, admin",
			items: [
				"Laporan penjualan dengan ekspor CSV.",
				"Riwayat stok per produk.",
				"Produk, kategori, promosi, dan pelanggan. Foto produk disimpan di R2.",
				"Log aktivitas, pengguna, serta pengaturan toko dan printer (admin).",
			],
		},
	},
	faq: {
		title: "FAQ arsitektur",
		items: [
			{
				q: "Apa stack-nya?",
				a: "Hono di Cloudflare Workers, D1 (SQLite) untuk data, Better Auth untuk sesi, Durable Object untuk WebSocket, R2 untuk foto produk, dan Midtrans untuk pembayaran daring.",
			},
			{
				q: "Bagaimana mencegah oversell saat checkout bersamaan?",
				a: "Batch D1 berjalan sebagai satu transaksi. Trigger pada kolom stok menolak nilai negatif dan membatalkan seluruh batch. Idempotency-Key mencegah pesanan ganda dari request yang diulang. Keduanya diuji.",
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
				a: "Versi v0.1.0, tahap awal. Halaman ini tidak memuat angka performa karena belum ada yang diukur.",
			},
		],
	},
	cta: {
		title: "Coba sekarang",
		body: "Buka demo atau baca kodenya.",
		demo: "Buka demo",
		repo: "Lihat di GitHub",
	},
	footer: { version: "POS Kasir v0.1.0", note: "Kode di GitHub." },
};

const en: Dict = {
	htmlLang: "en",
	meta: {
		title: "POS Kasir — Point of sale for small shops on Cloudflare Workers",
		description:
			"POS Kasir v0.1.0: a point of sale for small shops. Hono on Cloudflare Workers, D1, Better Auth, Durable Object for WebSocket, R2, and Midtrans.",
	},
	nav: {
		flow: "Flow",
		surfaces: "Surfaces",
		faq: "FAQ",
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
		stack:
			"Hono · Cloudflare Workers · D1 · Better Auth · Durable Object · R2 · Midtrans",
	},
	terminal: {
		title: "cashier / checkout",
		sample: "Sample data",
		items: [
			{ name: "Kopi Susu", qty: 2, price: 18000 },
			{ name: "Roti Bakar", qty: 1, price: 22000 },
			{ name: "Teh Tarik", qty: 1, price: 12000 },
		],
		total: "Total",
		method: "Method",
		methodValue: "QRIS",
		status: "Status",
		statusValue: "paid",
	},
	flow: {
		title: "From request to settlement",
		lead: "The path of one order through the API. Every stage can be read in api/src.",
		steps: [
			{
				title: "Request",
				body: "The cashier sends the order. An Idempotency-Key header is required: a retry after a dropped connection does not create a duplicate order.",
			},
			{
				title: "Session and role",
				body: "The Hono Worker checks the Better Auth session, then the role: admin, manager, or cashier.",
			},
			{
				title: "Write to D1",
				body: "The order, its items, and the stock history are written in one D1 batch. A database trigger rejects negative stock and rolls back the whole batch.",
			},
			{
				title: "Payment",
				body: "Cash or static QRIS through /pay/manual. Midtrans Snap is optional and active when MIDTRANS_SERVER_KEY is set.",
			},
			{
				title: "Webhook",
				body: "The Midtrans notification is verified with a SHA-512 signature, and the amount must equal the order total.",
			},
			{
				title: "Settlement",
				body: "The order becomes paid. A Durable Object broadcasts an order:paid event over WebSocket to connected cashiers.",
			},
		],
	},
	surfaces: {
		title: "Two surfaces: cashier and owner",
		roles: "Three roles with tiered access: admin, manager, cashier.",
		cashier: {
			name: "Cashier",
			role: "cashier",
			items: [
				"Open and close shifts, record cash in and out.",
				"Check out with cash, static QRIS, or Midtrans.",
				"Orders sync between cashiers over WebSocket.",
				"Print receipts over Web Bluetooth (ESC/POS, 58 mm) in a browser that supports it, such as Chrome or Edge.",
			],
		},
		owner: {
			name: "Owner",
			role: "manager, admin",
			items: [
				"Sales reports with CSV export.",
				"Stock history per product.",
				"Products, categories, promotions, and customers. Product photos are stored in R2.",
				"Activity log, users, and shop and printer settings (admin).",
			],
		},
	},
	faq: {
		title: "Architecture FAQ",
		items: [
			{
				q: "What is the stack?",
				a: "Hono on Cloudflare Workers, D1 (SQLite) for data, Better Auth for sessions, a Durable Object for WebSocket, R2 for product photos, and Midtrans for online payment.",
			},
			{
				q: "How is overselling prevented on concurrent checkout?",
				a: "The D1 batch runs as one transaction. A trigger on the stock column rejects negative values and rolls back the whole batch. Idempotency-Key prevents duplicate orders from repeated requests. Both are tested.",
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
				a: "Version v0.1.0, early stage. This page lists no performance numbers because none have been measured.",
			},
		],
	},
	cta: {
		title: "Try it now",
		body: "Open the demo or read the code.",
		demo: "Open demo",
		repo: "View on GitHub",
	},
	footer: { version: "POS Kasir v0.1.0", note: "Code on GitHub." },
};

export const dict: Record<Lang, Dict> = { id, en };
