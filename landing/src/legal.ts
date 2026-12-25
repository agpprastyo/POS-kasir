// DRAFT: not legal-reviewed. Owner must approve the wording (and fill any TODO in the PR) before merge.
export type Doc = {
	title: string;
	description: string;
	intro: string;
	sections: { h: string; p: string[]; ul: string[] }[];
};

export type Legal = {
	updatedLabel: string;
	updated: string;
	privacy: Doc;
	terms: Doc;
};

export const legalId: Legal = {
	updatedLabel: "Terakhir diperbarui",
	updated: "25 Desember 2026",
	privacy: {
		title: "Kebijakan Privasi",
		description:
			"Kebijakan Privasi LokaKas: data yang dikumpulkan, penyimpanan di Cloudflare, pembayaran lewat Midtrans, dan hak pengguna.",
		intro:
			"LokaKas adalah aplikasi kasir (point of sale) untuk UMKM. Kebijakan ini menjelaskan data apa yang kami kumpulkan, untuk apa, dan bagaimana Anda bisa mengendalikannya.",
		sections: [
			{
				h: "1. Cakupan",
				p: [
					"Kebijakan ini berlaku untuk situs lokakas.id dan layanan LokaKas yang kami jalankan sendiri (misalnya app.lokakas.id).",
					"LokaKas Community Edition adalah perangkat lunak open-source yang bisa dipasang di akun Cloudflare Anda sendiri. Pada instalasi self-host, Anda yang menjalankan layanan dan mengendalikan datanya; kebijakan ini tidak mengatur instalasi tersebut.",
				],
				ul: [],
			},
			{
				h: "2. Data yang kami kumpulkan",
				p: ["Saat Anda memakai layanan, data berikut disimpan:"],
				ul: [
					"Akun: nama, alamat email, peran (admin, manager, kasir), status aktif, dan kata sandi dalam bentuk hash. Bila Anda masuk dengan Google, kami menerima nama, email, dan foto profil; token Google tidak disimpan.",
					"Sesi: waktu sesi, alamat IP, dan user agent perangkat, untuk menjaga keamanan login.",
					"Data toko: nama toko, kategori, produk, foto produk, stok dan riwayat stok, metode pembayaran, promosi, dan pengaturan.",
					"Pesanan: item, jumlah, total, metode pembayaran, status, shift kasir, transaksi kas, dan alasan pembatalan.",
					"Data pelanggan toko yang Anda catat sendiri: nama, nomor telepon, email, alamat, dan poin.",
					"Log aktivitas: siapa melakukan tindakan apa pada data toko.",
				],
			},
			{
				h: "3. Cara kami memakai data",
				p: [
					"Data dipakai untuk menjalankan fitur kasir: login, mencatat pesanan, mengelola stok, laporan penjualan, dan sinkronisasi antar kasir. Kami juga memakainya untuk keamanan (pembatasan percobaan login, deteksi bot) dan untuk menjawab permintaan dukungan.",
					"Kami tidak menjual data Anda dan tidak memakainya untuk iklan.",
				],
				ul: [],
			},
			{
				h: "4. Penyimpanan dan penyedia layanan",
				p: ["Data disimpan dan diproses di infrastruktur Cloudflare:"],
				ul: [
					"Cloudflare Workers menjalankan API; D1 menyimpan data akun, toko, dan pesanan; R2 menyimpan foto produk; KV menyimpan cache pengaturan toko; Durable Objects dipakai untuk sinkronisasi antar kasir.",
					"Cloudflare Turnstile dapat dipakai pada halaman login untuk menahan bot.",
					"Midtrans memproses pembayaran daring (lihat bagian 5).",
					"Situs lokakas.id memuat font dari Google Fonts, sehingga Google dapat menerima alamat IP pengunjung.",
				],
			},
			{
				h: "5. Pembayaran lewat Midtrans",
				p: [
					"Pembayaran daring (misalnya QRIS) diproses oleh PT Midtrans. Data kartu dan data pembayaran sensitif dimasukkan langsung ke Midtrans dan tidak disimpan oleh LokaKas.",
					"LokaKas hanya menyimpan referensi pesanan, jumlah, dan status pembayaran yang dikirim Midtrans lewat webhook. Notifikasi webhook diverifikasi dengan tanda tangan SHA-512.",
				],
				ul: [],
			},
			{
				h: "6. Cookie dan penyimpanan lokal",
				p: [
					"Aplikasi memakai cookie sesi agar Anda tetap masuk. Situs ini menyimpan pilihan tema terang atau gelap di penyimpanan lokal browser. Kami tidak memakai cookie iklan atau pelacak pihak ketiga.",
				],
				ul: [],
			},
			{
				h: "7. Retensi dan keamanan",
				p: [
					"Data disimpan selama akun atau toko aktif, dan dihapus atas permintaan sesuai bagian 8. Data transaksi dapat kami simpan lebih lama bila hukum mewajibkan.",
					"Akses dibatasi menurut peran, koneksi memakai HTTPS, dan kunci rahasia disimpan sebagai secret Cloudflare. Tidak ada sistem yang sepenuhnya aman; bila terjadi insiden yang memengaruhi data Anda, kami akan memberi tahu lewat email.",
				],
				ul: [],
			},
			{
				h: "8. Hak Anda",
				p: [
					"Sesuai peraturan yang berlaku di Indonesia, termasuk Undang-Undang Pelindungan Data Pribadi, Anda berhak:",
				],
				ul: [
					"meminta akses ke data pribadi Anda;",
					"meminta perbaikan data yang keliru;",
					"meminta penghapusan akun dan data Anda;",
					"menarik persetujuan atau menolak pemrosesan tertentu.",
				],
			},
			{
				h: "9. Perubahan kebijakan",
				p: [
					"Bila kebijakan ini berubah, versi baru dimuat di halaman ini dengan tanggal pembaruan yang baru.",
				],
				ul: [],
			},
			{
				h: "10. Kontak",
				p: ["Pertanyaan atau permintaan terkait data: support@lokakas.id."],
				ul: [],
			},
		],
	},
	terms: {
		title: "Syarat & Ketentuan",
		description:
			"Syarat & Ketentuan LokaKas: ruang lingkup layanan, tanggung jawab pengguna, pembayaran, pembatalan dan refund, serta batasan tanggung jawab.",
		intro:
			"Dengan membuat akun atau memakai layanan LokaKas, Anda menyetujui syarat berikut. Bila tidak setuju, mohon jangan memakai layanan.",
		sections: [
			{
				h: "1. Ruang lingkup layanan",
				p: [
					"LokaKas adalah aplikasi kasir untuk toko dan UMKM: mencatat pesanan, mengelola produk dan stok, menerima pembayaran (tunai, transfer, debit, dan pembayaran daring lewat Midtrans), mengatur peran pengguna, mencetak struk, dan membuat laporan penjualan.",
					"LokaKas Community Edition adalah perangkat lunak open-source berlisensi MIT yang bisa Anda pasang sendiri (self-host). Layanan yang kami jalankan di lokakas.id dan app.lokakas.id mengikuti syarat ini.",
				],
				ul: [],
			},
			{
				h: "2. Akun dan tanggung jawab pengguna",
				p: ["Anda bertanggung jawab atas:"],
				ul: [
					"kebenaran data yang Anda masukkan, termasuk harga, stok, dan data pelanggan toko;",
					"menjaga kerahasiaan kata sandi dan akses akun kasir Anda;",
					"semua tindakan yang dilakukan lewat akun Anda dan akun staf toko Anda;",
					"memakai layanan sesuai hukum, termasuk kewajiban pajak dan perlindungan data pelanggan toko Anda;",
					"tidak mengganggu, membobol, atau menyalahgunakan layanan.",
				],
			},
			{
				h: "3. Pembayaran",
				p: [
					"Saat ini LokaKas Community Edition gratis dan kami tidak menagih biaya langganan.",
					"Pembayaran dari pelanggan toko Anda yang diproses lewat Midtrans tunduk pada syarat dan biaya Midtrans sesuai perjanjian Anda dengan Midtrans. Dana diteruskan oleh Midtrans ke pemilik toko; LokaKas tidak menahan dana dan tidak menyimpan data kartu.",
					"Bila di masa depan ada layanan berbayar, harga dan cara penagihannya akan diumumkan dan disetujui lebih dulu sebelum ada tagihan.",
				],
				ul: [],
			},
			{
				h: "4. Pembatalan dan refund",
				p: [
					"Pesanan dapat dibatalkan oleh pengguna yang berwenang di aplikasi dengan mencatat alasan pembatalan.",
					"Refund atas transaksi pelanggan toko menjadi tanggung jawab pemilik toko dan dilakukan lewat dashboard Midtrans sesuai ketentuan Midtrans, atau secara langsung untuk pembayaran tunai.",
					"Karena Community Edition gratis, tidak ada biaya layanan LokaKas yang perlu dikembalikan. Anda dapat berhenti memakai layanan dan meminta penghapusan akun kapan saja lewat support@lokakas.id.",
				],
				ul: [],
			},
			{
				h: "5. Ketersediaan dan perubahan layanan",
				p: [
					"Kami berupaya menjaga layanan tetap berjalan, tetapi tidak menjamin layanan bebas gangguan. Layanan bergantung pada pihak ketiga seperti Cloudflare dan Midtrans. Kami dapat mengubah atau menghentikan fitur dengan pemberitahuan yang wajar.",
				],
				ul: [],
			},
			{
				h: "6. Lisensi dan kekayaan intelektual",
				p: [
					"Kode LokaKas dilisensikan di bawah lisensi MIT. Nama dan logo LokaKas tidak boleh dipakai untuk menyesatkan pihak lain. Data toko tetap milik Anda.",
				],
				ul: [],
			},
			{
				h: "7. Batasan tanggung jawab",
				p: [
					"Layanan disediakan apa adanya. Sejauh diizinkan hukum, LokaKas tidak bertanggung jawab atas kerugian tidak langsung, kehilangan keuntungan, atau kehilangan data akibat gangguan pihak ketiga (termasuk Cloudflare dan Midtrans), kesalahan input pengguna, atau penggunaan di luar ketentuan ini. Anda sebaiknya menyimpan cadangan data penting, misalnya lewat ekspor laporan.",
				],
				ul: [],
			},
			{
				h: "8. Penghentian",
				p: [
					"Kami dapat menangguhkan akun yang melanggar syarat ini atau membahayakan layanan. Anda dapat menutup akun kapan saja.",
				],
				ul: [],
			},
			{
				h: "9. Hukum yang berlaku",
				p: ["Syarat ini tunduk pada hukum Republik Indonesia."],
				ul: [],
			},
			{
				h: "10. Kontak",
				p: ["Pertanyaan tentang syarat ini: support@lokakas.id."],
				ul: [],
			},
		],
	},
};

export const legalEn: Legal = {
	updatedLabel: "Last updated",
	updated: "December 25, 2026",
	privacy: {
		title: "Privacy Policy",
		description:
			"LokaKas Privacy Policy: data we collect, storage on Cloudflare, payments through Midtrans, and your rights.",
		intro:
			"LokaKas is a point of sale app for small shops. This policy explains what data we collect, why, and how you can control it.",
		sections: [
			{
				h: "1. Scope",
				p: [
					"This policy covers the lokakas.id website and the LokaKas service we run ourselves (for example app.lokakas.id).",
					"LokaKas Community Edition is open-source software you can deploy to your own Cloudflare account. On a self-hosted install you run the service and control the data; this policy does not govern that install.",
				],
				ul: [],
			},
			{
				h: "2. Data we collect",
				p: ["When you use the service, we store:"],
				ul: [
					"Account: name, email address, role (admin, manager, cashier), active status, and a hashed password. If you sign in with Google we receive your name, email, and profile photo; Google tokens are not stored.",
					"Sessions: session times, IP address, and device user agent, to keep sign-in secure.",
					"Shop data: shop name, categories, products, product photos, stock and stock history, payment methods, promotions, and settings.",
					"Orders: items, quantities, totals, payment method, status, cashier shift, cash transactions, and cancellation reasons.",
					"Shop customer data you enter yourself: name, phone number, email, address, and points.",
					"Activity log: who did what to the shop data.",
				],
			},
			{
				h: "3. How we use data",
				p: [
					"We use data to run the point of sale features: sign-in, recording orders, managing stock, sales reports, and sync between cashiers. We also use it for security (login rate limits, bot checks) and to answer support requests.",
					"We do not sell your data and do not use it for advertising.",
				],
				ul: [],
			},
			{
				h: "4. Storage and service providers",
				p: ["Data is stored and processed on Cloudflare infrastructure:"],
				ul: [
					"Cloudflare Workers runs the API; D1 stores account, shop, and order data; R2 stores product photos; KV caches shop settings; Durable Objects are used for sync between cashiers.",
					"Cloudflare Turnstile may be used on the login page to stop bots.",
					"Midtrans processes online payments (see section 5).",
					"The lokakas.id website loads fonts from Google Fonts, so Google may receive visitors' IP addresses.",
				],
			},
			{
				h: "5. Payments through Midtrans",
				p: [
					"Online payments (for example QRIS) are processed by PT Midtrans. Card data and other sensitive payment data go straight to Midtrans and are not stored by LokaKas.",
					"LokaKas only stores the order reference, amount, and payment status that Midtrans sends through a webhook. Webhook notifications are verified with a SHA-512 signature.",
				],
				ul: [],
			},
			{
				h: "6. Cookies and local storage",
				p: [
					"The app uses a session cookie to keep you signed in. This website stores your light or dark theme choice in the browser's local storage. We use no advertising or third-party tracking cookies.",
				],
				ul: [],
			},
			{
				h: "7. Retention and security",
				p: [
					"Data is kept while the account or shop is active, and deleted on request as described in section 8. We may keep transaction data longer where the law requires it.",
					"Access is limited by role, connections use HTTPS, and secret keys are kept as Cloudflare secrets. No system is completely secure; if an incident affects your data, we will tell you by email.",
				],
				ul: [],
			},
			{
				h: "8. Your rights",
				p: [
					"Under the laws that apply in Indonesia, including the Personal Data Protection Law, you have the right to:",
				],
				ul: [
					"ask for access to your personal data;",
					"ask for incorrect data to be corrected;",
					"ask for your account and data to be deleted;",
					"withdraw consent or object to certain processing.",
				],
			},
			{
				h: "9. Changes to this policy",
				p: [
					"If this policy changes, the new version is posted on this page with a new update date.",
				],
				ul: [],
			},
			{
				h: "10. Contact",
				p: ["Questions or data requests: support@lokakas.id."],
				ul: [],
			},
		],
	},
	terms: {
		title: "Terms & Conditions",
		description:
			"LokaKas Terms & Conditions: scope of service, user responsibilities, payments, cancellation and refunds, and limitation of liability.",
		intro:
			"By creating an account or using the LokaKas service, you agree to these terms. If you do not agree, please do not use the service.",
		sections: [
			{
				h: "1. Scope of service",
				p: [
					"LokaKas is a point of sale app for shops and small businesses: recording orders, managing products and stock, taking payments (cash, transfer, debit, and online payments through Midtrans), managing user roles, printing receipts, and building sales reports.",
					"LokaKas Community Edition is open-source software under the MIT license that you can deploy yourself (self-host). The service we run at lokakas.id and app.lokakas.id follows these terms.",
				],
				ul: [],
			},
			{
				h: "2. Accounts and user responsibilities",
				p: ["You are responsible for:"],
				ul: [
					"the accuracy of the data you enter, including prices, stock, and shop customer data;",
					"keeping your password and cashier account access confidential;",
					"all actions taken through your account and your staff accounts;",
					"using the service lawfully, including tax obligations and protecting your shop customers' data;",
					"not disrupting, breaking into, or abusing the service.",
				],
			},
			{
				h: "3. Payments",
				p: [
					"LokaKas Community Edition is currently free and we do not charge subscription fees.",
					"Payments from your shop's customers processed through Midtrans are subject to Midtrans' terms and fees under your agreement with Midtrans. Midtrans passes the funds to the shop owner; LokaKas does not hold funds and does not store card data.",
					"If a paid service is offered in future, its price and billing method will be announced and agreed before any charge.",
				],
				ul: [],
			},
			{
				h: "4. Cancellation and refunds",
				p: [
					"An authorized user can cancel an order in the app by recording a cancellation reason.",
					"Refunds of shop customers' transactions are the shop owner's responsibility and are made through the Midtrans dashboard under Midtrans' rules, or directly for cash payments.",
					"Because Community Edition is free, there is no LokaKas service fee to refund. You can stop using the service and ask for your account to be deleted at any time through support@lokakas.id.",
				],
				ul: [],
			},
			{
				h: "5. Availability and changes",
				p: [
					"We work to keep the service running but do not guarantee it is free of interruption. The service depends on third parties such as Cloudflare and Midtrans. We may change or discontinue features with reasonable notice.",
				],
				ul: [],
			},
			{
				h: "6. License and intellectual property",
				p: [
					"The LokaKas code is licensed under the MIT license. The LokaKas name and logo must not be used to mislead others. Your shop data remains yours.",
				],
				ul: [],
			},
			{
				h: "7. Limitation of liability",
				p: [
					"The service is provided as is. To the extent the law allows, LokaKas is not liable for indirect loss, lost profit, or data loss caused by third-party outages (including Cloudflare and Midtrans), user input errors, or use outside these terms. Keep backups of important data, for example by exporting reports.",
				],
				ul: [],
			},
			{
				h: "8. Termination",
				p: [
					"We may suspend an account that breaks these terms or endangers the service. You can close your account at any time.",
				],
				ul: [],
			},
			{
				h: "9. Governing law",
				p: [
					"These terms are governed by the laws of the Republic of Indonesia.",
				],
				ul: [],
			},
			{
				h: "10. Contact",
				p: ["Questions about these terms: support@lokakas.id."],
				ul: [],
			},
		],
	},
};
