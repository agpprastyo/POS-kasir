# Mode offline kasir: riset dan rancangan

Refs #244. Dokumen rancangan, belum ada kode. Implementasi dipecah jadi issue bertahap setelah pemilik menyetujui dan menjawab bagian "Keputusan untuk pemilik".

## Kondisi sekarang (dari kode)

| Area | Fakta | Lokasi |
|---|---|---|
| App shell | Tidak ada service worker, PWA, atau antrean lokal. Hanya `manifest.json` statis. Aset disajikan Worker (`ASSETS`, fallback SPA), `/api/*` diteruskan ke service binding `API` | `web/wrangler.jsonc`, `web/worker/index.ts`, `web/public/manifest.json` |
| Checkout | Dua panggilan berurutan: `POST /orders` (potong stok, hitung harga di server) lalu `POST /orders/:id/pay/manual`. Panggilan kedua butuh `id` dari balasan pertama | `web/src/routes/$locale/_dashboard.order.tsx`, `web/src/lib/api/query/orders.ts` |
| Idempotensi | Web sudah kirim `Idempotency-Key` (UUID per percobaan, reset saat keranjang berubah). API klaim kunci atomik di D1 per `(user_id, route, key)`, simpan balasan, hash body (beda body = 422), baris dihapus cron setelah 24 jam | `api/src/middleware/idempotency.ts`, `api/src/cron.ts` |
| Nomor order | `ORD-` + 8 hex acak dibuat server, `order_number` unik | `api/src/routes/orders.ts` |
| Stok | Server tolak `409 Insufficient stock` (cek di handler + trigger DB `products.stock < 0` untuk balapan) | `api/src/routes/orders.ts` |
| Shift | `shiftId` order = `SELECT id FROM shifts WHERE status = 'open' LIMIT 1` saat order dibuat (bukan per kasir). Mulai/akhiri shift hanya lewat API | `api/src/routes/orders.ts`, `api/src/routes/shifts.ts`, `web/src/context/ShiftContext.tsx` |
| Waktu order | `created_at` diisi server saat insert. Tidak ada kolom waktu dari klien | `api/src/db/schema.ts` |
| Promo | Panggilan terpisah `POST /orders/:id/apply-promotion`, diskon dihitung server | `api/src/routes/orders.ts` |
| Sesi | Cookie sesi (better-auth, `withCredentials`). Respons 401 langsung mengalihkan ke `/login` | `web/src/lib/api/client.ts` |
| Metode bayar | Web pilih alur dari nama seed: `Tunai` = input tunai, `QRIS` = Midtrans, lainnya = konfirmasi manual | `web/src/lib/api/query/payment-methods.ts` |

## Cakupan

Minimum yang bermakna (tahap 1 sampai 3):

| Masuk | Tidak masuk (tetap butuh online) |
|---|---|
| App shell terbuka saat offline (cache aset) | QRIS dinamis / Midtrans (webhook, polling) |
| Katalog produk, kategori, opsi, metode bayar dari cache terakhir (read-only, tandai "data per jam X") | Mulai/akhiri shift, kas masuk/keluar |
| Checkout **tunai** (`Tunai`) masuk antrean IndexedDB, sinkron otomatis saat online | Promo, batal/refund order, edit produk, laporan, manajemen user |
| Indikator status: offline, jumlah antrean, konflik | Pelanggan baru (hanya pelanggan yang sudah ada di cache) |
| Struk sementara dari data lokal | |

Transfer Bank dan Debit/EDC secara teknis bisa diantre (konfirmasi manual), tetapi uangnya tidak bisa diverifikasi offline. Usulan: tunda ke tahap 4 jika pemilik mau.

## Alur antrean (usulan)

1. Offline, kasir tekan Bayar tunai. Klien buat `clientOrderId` (UUID), dua `Idempotency-Key` (satu per panggilan), nomor struk sementara `OFF-<4 digit>`, dan simpan `{items, type, customerId, cashReceived, createdAtClient, userId}` di IndexedDB. Stok lokal dikurangi supaya produk tidak terjual melebihi stok terakhir yang diketahui.
2. Saat online (event `online` + ping ringan ke `/api/v1/...`; `navigator.onLine` saja tidak cukup), pemroses antrean jalan satu per satu, urut `createdAtClient`: `POST /orders` lalu `POST /orders/:id/pay/manual`, memakai kunci tersimpan. Langkah selesai disimpan di antrean, jadi crash di tengah aman diulang (kunci menjamin tidak ganda).
3. Sukses: hapus entri, petakan `OFF-xxxx` ke `ORD-xxxx` di riwayat. Gagal jaringan/5xx: coba lagi dengan backoff. Gagal 4xx: pindah ke daftar konflik, jangan diulang otomatis.

Opsi alternatif: endpoint batch baru `POST /orders/offline-sync` (satu transaksi, terima `clientOrderId`, `createdAtClient`, tunai). Lebih bersih untuk waktu dan shift, tapi butuh perubahan API dan skema. Lihat keputusan K2.

## Konflik dan strategi: server menang + laporan konflik

Prinsip: server tidak pernah dipaksa menerima data klien yang melanggar aturan. Penjualan yang ditolak tidak dihapus diam-diam; masuk daftar konflik (layar "Perlu ditinjau", dapat diekspor) agar manajer memutuskan.

| Konflik | Perilaku sekarang | Strategi offline |
|---|---|---|
| Stok kurang saat sinkron | `409 Insufficient stock`, trigger DB menolak stok < 0 | Order ditolak, masuk daftar konflik dengan nama produk dan selisih. Barang sudah diserahkan ke pelanggan, jadi manajer koreksi stok lalu tekan "Coba lagi", atau catat sebagai selisih. Opsi K3: izinkan stok negatif untuk sinkron offline (butuh ubah trigger) |
| Harga/opsi berubah | Server hitung ulang harga dari DB, abaikan harga klien | Total server bisa beda dari total yang dibayar pelanggan. Bandingkan `netTotal` server dengan total lokal: beda = konflik "harga berubah", jangan bayar otomatis. Tunai kurang dari total baru ditolak `400 Cash received is less than net total` |
| Produk dihapus/nonaktif | `404`/validasi | Konflik "produk tidak ada" |
| Pelanggan dihapus | `404 Customer not found` | Konflik. Opsi: kirim ulang tanpa `customerId` setelah konfirmasi |
| Promo | Panggilan terpisah, validasi di server | Tidak ada promo offline (tahap 1 sampai 3). Hindari diskon yang tidak bisa dibuktikan |
| Nomor order | Acak di server, tak bisa bentrok | Nomor struk sementara `OFF-xxxx` hanya lokal; setelah sinkron tampilkan `ORD-xxxx`. Struk offline harus mencantumkan "belum tersinkron" |
| Idempotensi | Kunci hidup 24 jam | Entri antrean lebih tua dari ~23 jam: sebelum kirim ulang cek `GET /orders` (cari lewat catatan/`clientOrderId` bila ada, lihat K2), karena kunci yang sudah dihapus cron akan membuat order ganda jika balasan sukses sebelumnya hilang. Kunci terikat `user_id`: antrean hanya boleh dikirim oleh user pemilik |
| Shift | `shiftId` = shift terbuka pertama saat order dibuat | Jika shift sudah ditutup sebelum sinkron, order masuk dengan `shiftId` NULL atau shift lain, kas laci tidak cocok. Aturan usulan: akhiri shift diblokir selama antrean tidak kosong (online). Dan waktu penjualan hilang karena `created_at` = waktu sinkron; butuh kolom `client_created_at` (K2) agar laporan harian benar |
| Sesi habis | 401 mengalihkan ke login | Saat ada antrean, jangan redirect otomatis. Tampilkan "login ulang untuk sinkron"; antrean tetap utuh |
| Duplikat dua perangkat | n/a | Antrean per perangkat, kunci per perangkat: tidak bentrok |

## Opsi teknis

| Opsi | Kelebihan | Kekurangan |
|---|---|---|
| A. `vite-plugin-pwa` (Workbox) | Precache manifest otomatis, update SW siap pakai, sedikit kode sendiri | Dependensi baru + runtime Workbox masuk `sw.js`. Kompatibilitas dengan `@cloudflare/vite-plugin` dan Vite 7 belum dicek (PoC) |
| B. Service worker tulis sendiri | Paling kecil (perkiraan 1 sampai 2 KB gzip), tanpa dependensi, kendali penuh atas apa yang di-cache | Harus buat sendiri daftar precache (nama aset berhash). Bisa lewat langkah build kecil yang membaca `dist` |
| C. Workbox modul tertentu (`workbox-precaching`, `workbox-routing`) di SW tulis sendiri | Tengah-tengah, precache teruji | Butuh langkah injeksi manifest (`workbox-build`) |

Penyimpanan antrean: `idb` (sekitar 1,2 KB gzip) atau IndexedDB mentah dengan pembungkus ~40 baris. Hindari Dexie (sekitar 16 KB gzip). Jangan pakai `localStorage` (sinkron, 5 MB, tidak aman untuk data banyak).

Usulan: **B** untuk SW + IndexedDB mentah/`idb`, antrean dimuat lazy. Alasan: anggaran JS ketat dan kebutuhan cache sempit (aset statis + beberapa GET katalog). Angka ukuran di atas perkiraan, ukur di PoC tahap 1.

Catatan Worker: `/sw.js` harus disajikan tanpa cache panjang (`Cache-Control: no-cache`) dan pada root `/` agar scope mencakup seluruh app. Fallback SPA di `wrangler.jsonc` sudah menangani navigasi.

Aturan cache SW:

- Aset berhash (`/assets/*`): precache, cache-first.
- Navigasi: balas `index.html` dari cache saat offline.
- `GET /api/v1/{products,categories,payment-methods,customers}`: stale-while-revalidate, daftar putih eksplisit. Semua `/api/auth/*` dan metode non-GET **tidak pernah** di-cache.
- Antrean checkout dikelola di thread utama (bukan Background Sync, tidak ada di Safari/iOS). Background Sync hanya bonus Chromium.

## Dampak ke anggaran JS

`perf/budget.json` (web): batas keras `initialJsKb 223.5`, `totalJsKb 452.5`, `cssKb 26` (gzip); target dokumen `docs/performance.md`: 300 / 500 / 30. Batas hanya boleh diperketat, melonggarkan butuh persetujuan pemilik.

| Komponen | Masuk initial? | Masuk total? | Perkiraan gzip |
|---|---|---|---|
| Kode daftar SW di `main.tsx` | Ya | Ya | <= 0,5 KB |
| `sw.js` (opsi B) | Tidak (bukan di `index.html`) | **Ya**: `scripts/bundle-budget.mjs` menjumlah semua `.js` di `dist` | 1 sampai 2 KB (opsi A: lebih besar, ukur) |
| Modul antrean + pemroses + IndexedDB | Tidak jika `import()` saat offline/checkout pertama | Ya | 3 sampai 5 KB |
| UI indikator + daftar konflik (lazy) | Indikator kecil: ya | Ya | 2 sampai 4 KB |
| Total tambahan | initial <= ~1 KB | ~7 sampai 12 KB | |

Terukur di tahap 1 (#316, gzip): `sw.js` 0,7 KB, chunk `offline` (pendaftaran SW + indikator, `import()` setelah event `load`) 0,46 KB; `initialJsKb` naik 0,23 (217,95 jadi 218,18, batas 219; kode `load` listener di `main.tsx` + `ErrorPage`); `totalJsKb` 446,65 sebelum, 447,998 sesudah (batas 448) setelah penghematan kecil di `sw.js`/chunk. Ruang tersisa < 0,1 KB: tahap berikut harus lebih dulu memangkas JS di tempat lain. Precache: shell (`/`), `index`/`app`/`login`/`offline` JS, CSS, font woff2; chunk `charts` dan `route-reports` tidak diprecache (di-cache saat dipakai pertama kali). `/api/*` tidak pernah di-cache SW pada tahap ini.

Kendali: modul berat wajib `import()` agar `initialJsKb` tak naik berarti. Tiap PR tahap harus menjalankan `node scripts/bundle-budget.mjs web` dan melampirkan selisih. Sisa ruang `totalJsKb` terhadap batas 452.5 harus diukur di awal tahap 1; jika tak cukup, tambahan harus diganti penghematan di tempat lain (bukan melonggarkan batas). Ukuran SW tidak memengaruhi LCP/TBT (diunduh setelah load), tetapi kunjungan pertama mengunduh seluruh precache di latar belakang: pertimbangkan tidak precache chunk laporan/grafik.

## Keamanan data lokal

| Risiko | Mitigasi usulan |
|---|---|
| Perangkat bersama / dicuri: antrean berisi penjualan, jumlah tunai, `customerId` | Simpan minimum (id produk, qty, total, tunai). Tanpa nama/telepon pelanggan. Antrean dan cache katalog dihapus saat logout bila antrean kosong; logout dengan antrean berisi diblokir (atau minta konfirmasi manajer) |
| Sesi | Cookie sesi tetap `httpOnly`, **tidak** disalin ke IndexedDB. Tidak ada login offline: kasir harus sudah login sebelum jaringan putus. Antrean menyimpan `userId`, hanya user itu yang boleh mengirim |
| Enkripsi IndexedDB | Kunci WebCrypto di perangkat yang sama tidak melindungi dari pemilik perangkat. Enkripsi bermakna butuh PIN/kata sandi turunan (PBKDF2): menambah gesekan di kasir dan kode. Usulan: **tidak dienkripsi** di tahap 1 (data bukan kredensial/kartu), putuskan di K5 |
| Cache SW membocorkan data | Daftar putih GET katalog saja; tak ada `/api/auth/*`, laporan, user, log aktivitas |
| Replay/manipulasi antrean oleh user | Server tetap hitung ulang harga, cek stok, cek peran. Antrean hanya mengirim item dan tunai; kunci idempotensi + hash body mencegah ganda |
| Cache lama setelah deploy | Versi cache per build, hapus cache lama saat `activate`; SW baru menunggu antrean selesai sebelum `skipWaiting` agar skema antrean tidak patah |

## Cara tes

| Lapisan | Cara |
|---|---|
| Unit (Vitest) | Modul antrean dengan `fake-indexeddb` (devDependency, tidak masuk bundle): urutan, backoff, kunci tetap saat ulang, entri 4xx pindah ke konflik, entri tua > 23 jam memeriksa dulu |
| API (Vitest) | Ulang `POST /orders` + `pay/manual` dengan kunci sama (sudah ada ORD-N02), stok kurang saat sinkron, harga berubah, shift tertutup |
| E2E (Playwright) | `context.setOffline(true)` dengan `serviceWorkers: 'allow'` (default config perlu dicek): muat app, matikan jaringan, reload tetap terbuka, checkout tunai masuk antrean, `setOffline(false)` lalu antrean kosong dan `POST /orders` terkirim satu kali per entri. Mock API E2E yang ada menolak kunci tak dikenal, jadi cukup diperluas |
| Manual | Matikan Wi-Fi sungguhan di tablet kasir (Android Chrome, iOS Safari), tutup tab di tengah sinkron, dua kasir satu toko |
| PNTC | Skenario baru ditambah ke `docs/pntc/orders-checkout.md` dengan ID `ORD-*` dan test pada PR yang sama; `sh scripts/pntc-check.sh` tidak boleh naik baseline |

## Tahap dan estimasi

Estimasi hari kerja satu pengembang, termasuk tes dan review. Tahap 1 mengukur ulang sebelum tahap berikut.

| Tahap | Isi | Estimasi |
|---|---|---|
| 0 | Wawancara desain dengan pemilik, putuskan K1 sampai K7, buat issue tahap | 0,5 hari |
| 1 | PoC + app shell offline: SW (opsi B), precache, fallback navigasi, header Worker, indikator online/offline, ukur anggaran, tes E2E reload offline | 3 sampai 4 hari |
| 2 | Cache katalog read-only (produk, kategori, metode bayar, pelanggan) dengan penanda umur data | 2 hari |
| 3 | Antrean checkout tunai: IndexedDB, pemroses dua langkah, struk sementara, pengaman sesi/shift/logout, UI status antrean. Memakai API yang ada | 5 sampai 6 hari |
| 4 | Penanganan konflik: layar "Perlu ditinjau", coba lagi, ekspor, pemeriksaan kunci > 23 jam | 3 hari |
| 5 | Perubahan API bila disetujui: `client_created_at`, `clientOrderId`, endpoint batch, kebijakan stok negatif (migrasi D1 + tes) | 3 sampai 4 hari |
| 6 | Opsional: Transfer/Debit di antrean, enkripsi dengan PIN, Background Sync | 2 sampai 4 hari |

Total tahap 1 sampai 5: sekitar 16 sampai 20 hari kerja. Tahap 1 dan 2 berguna sendiri (toko bisa membuka app dan melihat katalog saat putus), tahap 3 adalah nilai inti.

## Keputusan untuk pemilik

| ID | Pertanyaan | Usulan |
|---|---|---|
| K1 | Cakupan: hanya tunai, atau Transfer/Debit juga? | Hanya tunai dulu |
| K2 | Boleh ubah API/skema (`client_created_at`, `clientOrderId`, endpoint batch) agar waktu dan shift benar? Tanpa ini laporan harian memakai waktu sinkron | Ya, di tahap 5, tahap 3 tetap jalan tanpa itu dengan batasan di atas |
| K3 | Stok kurang saat sinkron: tolak (laporan konflik) atau izinkan stok negatif? | Tolak + konflik; barang sudah keluar, manajer yang koreksi |
| K4 | Promo/diskon saat offline: tidak ada, atau tersimpan dengan validasi ulang? | Tidak ada |
| K5 | Data lokal dienkripsi dengan PIN? Logout diblokir saat antrean berisi? | Tanpa enkripsi tahap 1; logout diblokir |
| K6 | Batas waktu/jumlah antrean (mis. maks 50 transaksi atau 24 jam) sebelum kasir dipaksa online? | 50 transaksi / 23 jam (selaras TTL kunci) |
| K7 | Boleh menambah SW + sekitar 7 sampai 12 KB gzip ke `totalJsKb` (batas 452.5) tanpa melonggarkan batas? | Ya, dengan lazy-load; ukur di tahap 1 |
| K8 | Perangkat kasir yang harus didukung (Android Chrome, iOS Safari, desktop)? Menentukan Background Sync dan kuota IndexedDB | Chrome Android + desktop, Safari best effort |
| K9 | Shift tak bisa mulai/akhir offline: cukup? | Ya |

Acceptance (dari issue): dokumen disetujui pemilik, lalu issue implementasi per tahap dibuat dari dokumen ini.
