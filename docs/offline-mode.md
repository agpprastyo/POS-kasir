# Mode offline kasir: riset dan rancangan

Closes #244. Dokumen riset dan rancangan checkout offline. Keputusan pemilik
2026-12-12 dicatat di #318, #319, dan #320. Implementasi bertahap:
#316 (tahap 1, selesai), #317 (tahap 2), #318 (tahap 3), #319 (tahap 4),
#320 (tahap 5, selesai). Tahap 6 opsional belum ada issue.

## Ringkasan keputusan

- Hanya tunai (`Tunai`) yang boleh antre offline. QRIS/Midtrans, promo,
  mulai/akhiri shift, kas masuk/keluar tetap butuh online.
- Antrean lokal IndexedDB (outbox) per perangkat, sinkron otomatis saat
  online memakai API yang ada: `POST /orders` lalu
  `POST /orders/:id/pay/manual`.
- Server menang atas semua konflik. Penjualan yang ditolak tidak dihapus
  diam-diam: masuk daftar konflik untuk diputuskan manajer.
- Tanpa enkripsi lokal tahap ini. Logout dan tutup shift diblokir selama
  user yang login masih punya entri yang akan dikirim (`pending`/`syncing`);
  entri `conflict` dan milik user lain tidak memblokir, hanya peringatan.
- Batas antrean 50 transaksi atau 23 jam (selaras TTL kunci idempotensi
  24 jam). Perangkat target: Chrome Android + desktop, Safari best effort.

## Kondisi sekarang (dari kode)

| Area | Fakta | Lokasi |
|---|---|---|
| App shell | SELESAI tahap 1 (#316): service worker tulis sendiri `web/sw/sw.js`, precache aset per build dari plugin `offlineShell` di `vite.config.ts` (chunk `charts`/`route-reports` tidak diprecache), navigasi offline balas shell dari cache, `/api/*` dan non-GET tidak pernah di-cache. Registrasi lazy setelah event `load` di `web/src/main.tsx` lewat `web/src/offline/mount.tsx`. Worker sajikan `/sw.js` dengan `Cache-Control: no-cache` | `web/sw/sw.js`, `web/vite.config.ts`, `web/worker/index.ts` |
| Checkout online | Dua panggilan berurutan: `POST /orders` (server hitung harga, potong stok) lalu `POST /orders/:id/pay/manual`. Panggilan kedua butuh `id` dari balasan pertama | `web/src/routes/$locale/_dashboard.order.tsx`, `web/src/lib/api/query/orders.ts` |
| Idempotensi | SELESAI sebagian (middleware, tahap 5 tidak mengubahnya): API klaim kunci atomik di D1 per `(user_id, route, key)`, simpan balasan sukses, hash body (beda body = 422), kunci non-2xx dilepas untuk retry, klaim `in_progress` basi > 60 detik boleh diambil alih, TTL 24 jam dibersihkan cron dan takeover inline. Web kirim kunci untuk create (per checkout, reset saat keranjang berubah) dan pay (acak per percobaan, belum persisten) | `api/src/middleware/idempotency.ts`, `api/src/cron.ts` |
| Waktu & ID klien | SELESAI tahap 5 (#320): kolom `client_created_at` dan `client_order_id` (unique index parsial `WHERE client_order_id IS NOT NULL`). Server tolak `clientCreatedAt` > now + 5 menit atau > 24 jam lalu (400), normalisasi ke UTC `YYYY-MM-DD HH:MM:SS`. Laporan pakai `coalesce(client_created_at, created_at)` agar transaksi offline masuk hari penjualan | `api/drizzle/0006_orders_client_fields.sql`, `api/src/routes/orders.ts`, `api/src/routes/reports.ts`, `shared/src/orders.ts` |
| Nomor order | `ORD-` + 8 hex acak dibuat server, unik. Nomor lokal sementara hanya di perangkat | `api/src/routes/orders.ts` |
| Stok | Server tolak stok kurang: handler cek + trigger DB `products.stock < 0` membatalkan satu batch D1 (order + item + riwayat stok) | `api/src/routes/orders.ts` |
| Bayar manual | `POST /pay/manual` satu UPDATE terjaga status (`open`/`in_progress`/`ready`) + tunai >= total. Order sudah `paid` = 400 | `api/src/routes/orders.ts` |
| Shift | `shiftId` = `SELECT id FROM shifts WHERE status = 'open' LIMIT 1` saat order dibuat di server (waktu sinkron, bukan waktu jual). Mulai/akhiri shift hanya lewat API | `api/src/routes/orders.ts`, `api/src/routes/shifts.ts`, `web/src/context/ShiftContext.tsx` |
| Sesi | Cookie sesi better-auth `httpOnly` (`withCredentials`). Respons 401 mengalihkan ke `/login` | `web/src/lib/api/client.ts` |
| Metode bayar | Web pilih alur dari nama seed: `Tunai` = input tunai, `QRIS` = Midtrans, lainnya = konfirmasi manual | `web/src/lib/api/query/payment-methods.ts` |

## Cakupan

Minimum yang bermakna (tahap 1 sampai 4):

| Masuk | Tidak masuk (tetap butuh online) |
|---|---|
| App shell terbuka saat offline (tahap 1, selesai) | QRIS dinamis / Midtrans (Intinya webhook, polling, redirect) |
| Katalog, kategori, metode bayar, pelanggan dari cache terakhir, read-only, bertanda umur data (tahap 2, #317) | Promo offline (validasi harga server tidak bisa dibuktikan dari perangkat) |
| Checkout **tunai** masuk outbox IndexedDB, struk sementara, sinkron otomatis saat online (tahap 3, #318) | Mulai/akhiri shift, kas masuk/keluar (tutup shift diblokir selama antrean berisi) |
| Indikator status: offline, jumlah antrean, konflik | Edit produk/harga, laporan, manajemen user, pelanggan baru |
| Layar konflik "Perlu ditinjau": coba lagi, buang dengan izin manajer, ekspor (tahap 4, #319) | Transfer Bank, Debit/EDC, QRIS statis manual (tahap 6 opsional, uang tidak bisa diverifikasi offline) |

## Rancangan outbox IndexedDB (tahap 3, #318)

Penyimpanan antrean: IndexedDB mentah dengan pembungkus kecil di modul lazy,
atau `idb` (~1,2 KB gzip). Hindari Dexie (~16 KB gzip) dan `localStorage`
(sinkron, kuota 5 MB). Belum ada dependensi IndexedDB di `web/` saat dokumen
ini ditulis; pilihan final diukur di PR tahap 3 terhadap `perf/budget.json`.

### Skema

Database `pos-outbox` versi 1, satu object store `outbox` dengan
`keyPath: "clientOrderId"` dan index `by_created` pada `createdAtClient`.
Minta `navigator.storage.persist()` sekali per sesi saat antrean pertama
dibuat, **tanpa di-await**: `enqueue` mengembalikan `persisted` (promise)
agar struk tidak menunggu prompt browser (Firefox). Jika jawabannya
`false`, tampilkan peringatan bahwa data bisa hilang saat kuota penuh
(IndexedDB dan Cache Storage sama-sama bisa dieviktik browser).

| Field | Isi |
|---|---|
| `clientOrderId` | UUID, primary key. Dikirim sebagai `clientOrderId` API (batas 100 karakter, lolos validasi `shared/src/orders.ts`) |
| `localRef` | Nomor struk sementara `OFF-<4 digit>` untuk struk/cetakan lokal |
| `userId` | Pemilik sesi saat enqueue. Hanya user ini yang boleh menyinkronkan |
| `createdAtClient` | ISO 8601 waktu jual lokal. Dikirim sebagai `clientCreatedAt` |
| `payload` | `{type, customerId?, items: [{productId, quantity, optionIds?}], paymentMethodId, cashReceived}` — persis body API, tanpa harga |
| `snapshot` | Nama produk, qty, harga lokal per baris, `expectedTotal`. Hanya untuk struk sementara dan layar konflik; server tidak pernah percaya field ini |
| `keys.create` / `keys.pay` | `Idempotency-Key` UUID per panggilan, dibuat sekali saat enqueue, tidak pernah diganti selama body sama |
| `serverOrderId` / `serverOrderNumber` / `serverNetTotal` | Diisi segera setelah create sukses, sebelum pay dicoba |
| `state` | `pending` \| `syncing` \| `conflict` \| selesai (entri dihapus) |
| `attempts`, `nextAttemptAt`, `lastError` | `{status, message, at}` untuk backoff dan layar konflik |
| `conflict` | `{reason, detail, at}` saat masuk daftar konflik |

Data pribadi minimum: tanpa nama/telepon pelanggan, tanpa kredensial.
`customerId` saja cukup karena API hanya butuh ID (404 bila sudah dihapus,
lihat tabel konflik).

### Alur enqueue (offline)

1. Kasir tekan Bayar tunai. Klien buat entri di atas dalam satu transaksi
   IndexedDB, lalu tampilkan struk sementara berlabel "belum tersinkron".
   Transaksi selesai sebelum keranjang dikosongkan: crash setelah enqueue
   tidak kehilangan penjualan.
2. Stok lokal dari cache katalog (tahap 2) dikurangi qty antrean supaya
   kasir tidak menjual melebihi stok terakhir yang diketahui. Ini
   pengaman tampilan saja; stok di perangkat lain tidak terlihat.
3. Batas keras ditegakkan saat enqueue: antrean >= 50 entri atau entri
   tertua berumur >= 23 jam = checkout offline ditolak dengan pesan
   "sinkronkan dulu". Batas 23 jam memberi margin terhadap TTL kunci 24 jam
   dan penolakan `clientCreatedAt` > 24 jam di server.

### Alur sinkron (online)

Pemroses antrean jalan satu per satu berurut `createdAtClient`, dipicu saat
enqueue, event `online`, aplikasi dimuat, tab kembali terlihat, dan tombol
coba lagi manual. `navigator.onLine` saja tidak cukup (portal captive
mengaku online): pemroses memverifikasi dengan panggilan GET ringan yang
sudah ada, misalnya daftar metode bayar, sebelum mengirim POST.

Per entri, dalam urutan ketat:

1. Lewati bila `state = conflict`, atau `userId` entri berbeda dari sesi
   aktif, atau `nextAttemptAt` belum lewat.
2. Klaim entri (`syncing` + lease waktu). Lease hanya pengaman multi-tab
   dan crash; kebenaran akhir tetap di server lewat kunci idempotensi dan
   `clientOrderId`, jadi dua tab yang sama-sama mencoba tidak bisa membuat
   order ganda.
3. Bila `serverOrderId` kosong: `POST /orders` dengan body
   `{...payload, clientCreatedAt, clientOrderId}` dan header
   `Idempotency-Key: keys.create`. Simpan `serverOrderId`, nomor `ORD-`,
   dan `serverNetTotal` dalam transaksi terpisah sebelum lanjut.
4. Bandingkan `serverNetTotal` dengan `snapshot.expectedTotal`. Beda =
   konflik "harga berubah", **jangan bayar otomatis** (lihat konflik).
5. `POST /orders/:id/pay/manual` dengan
   `{paymentMethodId, cashReceived}` dan header
   `Idempotency-Key: keys.pay`.
6. Sukses: hapus entri, petakan `localRef` ke nomor `ORD-` di riwayat
   lokal. Balasan 2xx divalidasi sebelum dipercaya: create harus
   membawa `data.id` (string) dan `data.netTotal` (integer), pay harus
   `data.status = "paid"`, probe harus `data` berupa array. Balasan 2xx
   lain (halaman portal captive) diperlakukan retry, tidak pernah
   konflik `price_changed` dan tidak pernah menghapus entri.
   Setiap request punya batas waktu 30 detik (`REQUEST_TIMEOUT_MS`,
   3 request berurutan harus tetap < lease 2 menit); timeout dihitung
   seperti jaringan putus.
7. Gagal, retry otomatis (`attempts++`, `nextAttemptAt` = backoff 2s, 5s,
   15s, 60s, lalu maks 5 menit, state kembali `pending`): tanpa
   respons (jaringan/timeout), 5xx, 408, 429, dan 409 dengan pesan
   `Request in progress` (middleware idempotensi: duplikat masih jalan
   atau klaim crash). Tanpa respons = sinkron berhenti (`offline`);
   kegagalan yang dijawab server hanya menunda entri itu, antrean
   lanjut ke entri berikutnya. Batas 10 percobaan (`MAX_ATTEMPTS`) hanya
   diperiksa pada kegagalan yang dijawab server (jaringan/timeout tidak
   pernah menjadikan konflik); setelah itu entri yang **belum** punya `serverOrderId` pindah ke `conflict`
   `server_error`. Entri yang sudah punya `serverOrderId` tidak pernah
   dibatasi: retry terus dengan backoff 5 menit, tidak pernah jadi
   konflik karena percobaan habis.
   Gagal 4xx lain (termasuk 409 selain `Request in progress`, 422):
   pindah ke `conflict` dengan alasan server, antrean lanjut
   (konflik tidak memblokir antrean).
   401: berhenti, antrean utuh, minta login ulang (jangan redirect
   otomatis; guard di `web/src/lib/api/client.ts` memeriksa outbox, #404).

Crash di tengah langkah mana pun aman diulang dari awal langkah itu,
dengan aturan replay di bagian Idempotensi.

Endpoint batch `POST /orders/offline-sync` dipertimbangkan dan **ditolak
untuk sekarang**: tahap 5 (#320) sudah memberi `clientOrderId` +
`clientCreatedAt` tanpa endpoint baru, dan alur dua langkah yang sama
dengan checkout online mengurangi permukaan API. Batch hanya dibuka lagi
bila pemrosesan satu-satu terbukti bermasalah di lapangan (mis. antrean
50 entri terasa lambat).

## Idempotensi: tiga lapis

Sinkron ulang tidak boleh membuat order atau pembayaran ganda. Urutan
pemeriksaan saat entri dikirim ulang:

| Lapis | Mekanisme | Perilaku replay |
|---|---|---|
| 1. `Idempotency-Key` per panggilan (tersimpan di outbox) | Hash body SHA-256 dan klaim atomik per `(user_id, route, key)` di D1. Beda body dengan kunci sama = 422. Respons non-2xx melepas kunci. TTL 24 jam (cron hapus + takeover inline) | <= 24 jam: balasan sukses tersimpan dikembalikan persis. `keys.create` dan `keys.pay` terpisah karena route berbeda |
| 2. `clientOrderId` (tahap 5) | Unique index parsial di `orders.client_order_id`. Diperiksa server **sebelum** validasi `clientCreatedAt` | Kunci kedaluwarsa pun aman: `POST /orders` dengan `clientOrderId` yang sama dan user sama mengembalikan order lama ("Order already created"). User lain = 409 |
| 3. Guard status bayar | Update `pay/manual` hanya menyentuh status bayar `open`/`in_progress`/`ready` | Kunci pay kedaluwarsa setelah pembayaran sukses: percobaan ulang balas 400 `Order cannot be paid in status 'paid'`. Pemroses lalu `GET /orders/:id`: bila `paid` dan `paymentMethodId` + `cashReceived` cocok dengan entri, tandai selesai; tidak cocok = konflik |

Konsekuensi batas waktu yang keras:

- Create belum pernah berhasil dan umur > 24 jam: server tolak
  `clientCreatedAt` dengan 400. Entri masuk konflik "terlalu lama";
  manajer membuat ulang secara online (waktu baru) atau membuang entri.
  Inilah alasan batas enqueue 23 jam.
- Create sudah berhasil, pay belum: replay create mengembalikan order
  lama lewat lapis 2, lalu pay dilanjutkan dengan `keys.pay` sendiri.
- Mengubah body entri (mis. membuang `customerId` yang sudah terhapus)
  wajib merotasi `keys.create`: kunci lama + body beda = 422. `clientOrderId`
  tetap, jadi lapis 2 tetap melindungi dari duplikat.
- 422 dari server berarti body berubah tanpa rotasi kunci atau entri
  korup. Perlakukan sebagai konflik "data tidak valid", jangan retry
  otomatis; ekspor entri mentah untuk investigasi.

Catatan perilaku web saat ini yang harus diubah tahap 3: kunci pay di
`useConfirmManualPaymentMutation` acak per percobaan. Untuk antrean,
kunci pay wajib persisten di outbox sebelum percobaan pertama.

## Konflik dan strategi: server menang + laporan konflik

Prinsip: server tidak pernah dipaksa menerima data klien yang melanggar
aturan. Penjualan yang ditolak tidak dihapus diam-diam; masuk daftar
konflik (tahap 4, #319) agar manajer memutuskan. Konflik tidak memblokir
entri antrean lain.

| Konflik | Respons server | Aksi manajer di layar konflik |
|---|---|---|
| Stok kurang saat sinkron | 409 `Insufficient stock`, batch D1 rollback utuh | Koreksi stok lalu "Coba lagi", atau buang entri dengan alasan. Keputusan pemilik: tolak + konflik (bukan stok negatif) |
| Harga/opsi berubah | Server hitung ulang dari DB; total baru di response create | Bila `cashReceived >= serverNetTotal`: "Terima total baru" lalu bayar manual. Bila kurang: pelanggan bayar selisih secara online, kasir ubah `cashReceived` di entri (pay belum sukses, kunci pay aman dipakai ulang dengan body baru karena kegagalan non-2xx melepas kunci), lalu coba lagi |
| Tunai kurang dari total server (tanpa perubahan harga terdeteksi) | 400 `Cash received is less than net total` | Sama seperti baris di atas |
| Waktu jual > 24 jam, create belum berhasil | 400 `clientCreatedAt is older than 24 hours` | Buat ulang online dengan waktu sekarang, atau buang entri dengan alasan |
| `clientCreatedAt` di masa depan > 5 menit (jam perangkat salah) | 400 `clientCreatedAt is in the future` | Perbaiki jam perangkat lalu coba lagi; enqueue tetap menyimpan waktu lokal agar penjualan tidak hilang |
| Produk dihapus/nonaktif | 404/validasi body | Ganti item tidak tersedia dari daftar konflik, atau buang entri |
| Pelanggan dihapus | 404 `Customer <id> not found` | "Kirim tanpa pelanggan": hapus `customerId`, rotasi `keys.create`, coba lagi |
| `clientOrderId` milik user lain | 409 `clientOrderId already used` | Konflik data: jangan retry. Ekspor dan investigasi (perangkat/UUID tertukar) |
| Order sudah `paid` tapi rincian beda (lapis 3) | Verifikasi GET tidak cocok | Konflik: jangan bayar lagi, manajer cocokkan dengan kas laci |
| Order server sudah dibayar/dibatalkan orang lain sebelum pay antrean | 400 status tidak bisa dibayar | Konflik: tampilkan status server saat ini |
| Shift sudah tutup sebelum sinkron | Bayar tunai ditolak 409 `details.code` `SHIFT_REQUIRED` bila kasir tidak punya shift terbuka dan shift pembuatan sudah tutup (#489); entri jadi `conflict` (order sudah ada, `clientOrderId` yang sama mengembalikannya). Buka shift lalu coba lagi. Bila ada shift terbuka, `shiftId` terisi shift itu | Dicegah sebisa mungkin: tutup shift diblokir selama antrean berisi (tahap 3). Sisa kasus (shift ditutup dari perangkat/admin lain): laporan harian tetap benar hari jualnya via `client_created_at`, tetapi atribusi shift dan kas laci bisa meleset; manajer koreksi lewat tutup shift + catatan selisih |
| Percobaan habis (10x jawaban 5xx/408/429/409 in-progress/2xx tak valid) pada entri tanpa `serverOrderId` | `server_error` | Coba lagi bila server pulih, atau buang entri dengan alasan. Entri dengan `serverOrderId` tidak masuk jalur ini (retry tanpa batas) |
| Sesi habis (401) | 401 | Bukan konflik. Sinkron berhenti, antrean utuh, kasir login ulang sebagai user pemilik antrean. Bila hanya ada entri `conflict` atau milik user lain, tidak ada permintaan login ulang: redirect `/login` seperti biasa |

Pembuangan entri konflik hanya oleh peran manajer, dengan alasan yang
tersimpan, dan hanya untuk entri yang belum punya `serverOrderId`. Entri
yang sudah terbuat di server tetapi gagal bayar tidak boleh dibuang dari
outbox: order server tetap ada (`open`) dan harus diselesaikan lewat alur
online biasa (bayar manual di riwayat, atau batalkan), baru entri lokal
boleh ditandai selesai.

## Opsi teknis

| Opsi | Kelebihan | Kekurangan |
|---|---|---|
| A. `vite-plugin-pwa` (Workbox) | Precache manifest otomatis, update SW siap pakai | Dependensi baru + runtime Workbox. Kompatibilitas dengan `@cloudflare/vite-plugin` belum terbukti. **Tidak dipilih**: tahap 1 membuktikan opsi B cukup |
| B. Service worker tulis sendiri | Paling kecil, tanpa dependensi, kendali penuh atas cache. Sudah terpasang tahap 1: `web/sw/sw.js` ~0,7 KB gzip terukur di #316 | Daftar precache dibuat plugin build kecil yang membaca bundle |
| C. Workbox modul tertentu di SW tulis sendiri | Precache teruji di tengah jalan | Langkah injeksi manifest ekstra |

Keputusan: **B** (sudah berjalan). Cache SW tahap ini hanya aset shell;
tahap 2 menambah daftar putih GET katalog lewat SW atau cache terpisah,
dengan cap waktu kedaluwarsa dan penanda umur data. Jangan cache
`/api/auth/*`, laporan, user, atau log aktivitas. Antrean dikelola thread
utama, bukan Background Sync (tidak ada di Safari/iOS); Chrome Android
boleh memakai Background Sync hanya sebagai pemicu tambahan, bukan
sumber kebenaran.

Catatan Worker: `/sw.js` disajikan `Cache-Control: no-cache` di root
(sudah berjalan di `web/worker/index.ts`) agar versi baru tidak terjebak
cache lama.

## Dampak ke anggaran JS

`perf/budget.json` (web): batas keras `initialJsKb 186`, `totalJsKb 446.5`,
`cssKb 26` (gzip); target `docs/performance.md`: 300 / 500 / 30. Batas
hanya boleh diperketat; melonggarkan butuh persetujuan pemilik.

Terukur tahap 1 (#316): `sw.js` 0,7 KB gzip, chunk `offline` 0,46 KB
(`import()` setelah event `load`, di luar initial), `initialJsKb` naik
0,23 KB. Angka ini dari PR tahap 1; tiap tahap berikutnya wajib menjalankan
`node scripts/bundle-budget.mjs web` dan melampirkan selisih di PR.

| Komponen tahap 2-4 | Masuk initial? | Masuk total? | Perkiraan gzip |
|---|---|---|---|
| Cache katalog + penanda umur data | Tidak, lazy | Ya | 2 sampai 4 KB |
| Modul outbox + pemroses sinkron | Tidak, `import()` saat checkout offline pertama | Ya | 3 sampai 5 KB |
| UI indikator antrean + layar konflik (lazy) | Indikator kecil: ya | Ya | 2 sampai 4 KB |
| Total tambahan tahap 2-4 | <= ~1 KB | ~7 sampai 13 KB |  |

Ruang `totalJsKb` terhadap batas 446.5 ketat: bila tak cukup, tambahan
diganti dengan penghematan di tempat lain, bukan melonggarkan batas.
Ukuran SW tidak memengaruhi LCP/TBT (diunduh setelah load), tetapi
kunjungan pertama mengunduh seluruh precache di latar belakang; chunk
berat (`charts`, `route-reports`) tetap di luar precache.

## Keamanan data lokal

| Risiko | Mitigasi (keputusan pemilik) |
|---|---|
| Perangkat bersama/dicuri: antrean berisi penjualan dan jumlah tunai | Simpan minimum (ID produk, qty, total, tunai, `customerId`; tanpa nama/telepon). Tanpa enkripsi tahap ini, ditegaskan lagi di K5 |
| Sesi | Cookie `httpOnly` tidak disalin ke IndexedDB. Tidak ada login offline: kasir harus sudah login sebelum jaringan putus. Muat ulang offline (#498): pengguna sesi terakhir dan status shift disimpan di cache katalog (`session`, `shift-current`) dan dipakai hanya saat server tidak menjawab (jaringan putus, atau 200 non-JSON seperti halaman captive portal); umur maksimal 24 jam (`CATALOG_STALE_MS`, sama dengan data katalog; lebih tua = layar offline). Hanya jawaban JSON "tanpa user" atau 401 menghapus cache; 403 dan 5xx tidak pernah dilayani dari cache dan tidak menghapusnya (5xx, mis. 502 Cloudflare saat origin mati, tetap ke halaman error). Logout saat offline: `/sign-out` gagal, tetapi salinan sesi, shift, dan katalog di perangkat tetap dihapus agar `/login` tampil dan kasir berikutnya tidak masuk ke dashboard kasir sebelumnya; outbox (penjualan belum tersinkron) tidak dihapus. Cookie server (`httpOnly`) tetap valid sampai `/sign-out` terkirim, jadi logout offline menyimpan penanda `pendingSignOut` di `localStorage` (tanpa rahasia): selama penanda ada, aplikasi bertindak sebagai logout (`get-session` tidak ditanya dan salinan sesi tidak dilayani, `/login` tampil), dan `/sign-out` dikirim ulang pada event `online` serta sebelum `get-session` pertama saat boot. Penanda dihapus saat `/sign-out` dijawab 2xx atau 401, atau saat login baru berhasil. Isi salinan: `id`, `name`, `username`, `email`, `role`, `avatar` (bisa data URL), `is_active`, timestamp; tanpa token atau cookie. Antrean menyimpan `userId`; hanya user itu yang menyinkronkan |
| Logout dengan antrean berisi | Diblokir (tahap 3) hanya oleh entri user yang sedang login berstatus `pending`/`syncing` (yang akan dikirim sinkron), bukan sekadar konfirmasi: tujuan agar penjualan offline tidak yatim. Entri `conflict` dan milik user lain tidak memblokir (tidak bisa dikirim, tunggu layar konflik #319): tetap utuh di IndexedDB, hanya muncul peringatan |
| Cache katalog membocorkan data | Daftar putih GET katalog saja. Logout dengan antrean kosong menghapus cache katalog dan outbox kosong |
| Replay/manipulasi antrean oleh user | Server hitung ulang harga, cek stok, cek peran, cek kepemilikan `clientOrderId`. Antrean hanya mengirim item dan tunai |
| Cache lama setelah deploy | Nama cache per build (hash di plugin), cache lama dihapus saat `activate` (sudah jalan tahap 1) |
| Tab ditutup paksa saat sinkron | Lease `syncing` kedaluwarsa dan entri kembali `pending` saat pemroses berikutnya jalan; langkah create/pay diulang aman lewat tiga lapis idempotensi |

## Cara tes

| Lapisan | Cara |
|---|---|
| Unit (Vitest) | Modul outbox dengan `fake-indexeddb` (devDependency khusus tes, tidak masuk bundle): enqueue dalam transaksi, urutan FIFO, backoff, kunci tetap saat ulang, rotasi kunci saat body berubah, 4xx pindah ke konflik tanpa memblokir entri lain, lease basi diambil alih |
| API (Vitest) | Ulang `POST /orders` dengan `clientOrderId` sama sesudah kunci idempotensi kedaluwarsa mengembalikan order sama; user lain 409; `clientCreatedAt` masa depan/>24 jam 400; stok kurang 409; bayar ulang order `paid` 400. Sebagian sudah ada dari tahap 5 (#320) |
| E2E (Playwright) | `context.setOffline(true)`: aplikasi sudah online sekali, putus, reload tetap terbuka (OFFL-P01...N03 tahap 1), checkout tunai masuk outbox + struk sementara, non-tunai dan promo ditolak, `setOffline(false)` lalu outbox kosong dan tercipta tepat satu order `paid` per entri. Skenario sinkron ulang dua kali tanpa duplikat |
| Manual | Matikan Wi-Fi sungguhan di tablet kasir (Android Chrome, iOS Safari), tutup tab di tengah sinkron, dua kasir satu toko, jam perangkat digeser, antrean > 24 jam |
| PNTC | Skenario `ORD-*` baru di `docs/pntc/orders-checkout.md` pada PR tahap 3/4 yang sama; `sh scripts/pntc-check.sh` tidak boleh naik baseline |

## Tahap dan estimasi

Estimasi hari kerja satu pengembang termasuk tes dan review, dari dokumen
awal. Tahap 5 selesai mendahului urutan karena keputusan API, dan tahap 1
sudah terukur; sisa estimasi tahap 2-4 perlu diukur ulang saat PR jalan.

| Tahap | Isi | Status |
|---|---|---|
| 0 | Riset, wawancara pemilik, keputusan K1-K9 | Selesai 2026-12-12 (dokumen ini + #318/#319/#320) |
| 1 | App shell offline: SW opsi B, precache, fallback navigasi, header Worker, indikator, anggaran JS, E2E reload offline | Selesai (#316, PR #335) |
| 2 | Cache katalog read-only dengan penanda umur data | Selesai (#317): cache IndexedDB `pos-catalog` di `web/src/offline/catalog-cache.ts` (lazy), penanda "Data per ..." di halaman kasir, peringatan bila data > 24 jam, pesan cache kosong; `/api/*` tetap tidak masuk cache service worker |
| 3 | Outbox checkout tunai, pemroses dua langkah, struk sementara, pengaman sesi/shift/logout, batas 50/23 jam | Sebagian (#318): bagian 1 selesai (#402), modul murni `web/src/offline/outbox.ts` + `sync.ts` dengan tes `fake-indexeddb`, belum dipasang ke checkout; bagian 2a selesai (#451): antrean status + indikator ("Belum tersinkron: N", tombol sinkron manual, pemicu muat aplikasi/`online`/tab terlihat) di `web/src/offline/queue.ts` + `mount.tsx`; bagian 2b selesai (#403): checkout tunai offline masuk outbox (`web/src/offline/checkout.ts`, dialog lazy `OfflineCashDialog`), struk sementara `OFF-NNNN` "belum tersinkron", non-tunai dan promo tidak ditawarkan offline, stok cache katalog dikurangi (tampilan saja), batas 50/23 jam dengan pesan "sinkronkan dulu", sinkron setelah login; bagian 3 selesai (#404): logout dan tutup shift diblokir hanya oleh entri user yang sedang login berstatus `pending`/`syncing` (outbox benar-benar kosong: outbox dan cache katalog dihapus; entri `conflict`/user lain tidak memblokir, tidak dihapus, hanya peringatan), 401 saat sinkron menghentikan pemroses dan meminta login ulang tanpa redirect otomatis (`http` memeriksa outbox lewat `promptRelogin` di `queue.ts`), checkout online yang gagal jaringan atau tanpa jawaban 15 detik jatuh ke antrean (satu `clientOrderId` dengan percobaan online); konflik/pengguna lain di badge (#319) terbuka |
| 4 | Layar konflik "Perlu ditinjau": terima total baru, kirim tanpa pelanggan, coba lagi, buang oleh manajer, ekspor | Terbuka (#319) |
| 5 | `client_created_at` + `clientOrderId` di API (migrasi D1 `0006`, validasi server, laporan `coalesce`). Endpoint batch ditolak untuk sekarang | Selesai (#320, PR #336) |
| 6 | Opsional: Transfer/Debit/QRIS statis di antrean, enkripsi PIN, Background Sync | Belum ada issue; putuskan setelah tahap 3-4 live |

## Keputusan yang sudah diputuskan pemilik (2026-12-12)

Sumber: catatan keputusan di #318, #319, #320.

| ID | Keputusan |
|---|---|
| K1 | Cakupan hanya tunai. Transfer/Debit/QRIS manual ditunda (tahap 6 opsional) |
| K2 | Perubahan API/skema disetujui dan selesai di tahap 5 (#320). Endpoint batch tidak dibuat |
| K3 | Stok kurang saat sinkron: tolak + masuk daftar konflik. Stok negatif tidak diizinkan |
| K4 | Promo offline tidak ada |
| K5 | Tanpa enkripsi IndexedDB. Logout diblokir selama user yang login punya entri yang akan dikirim |
| K6 | Batas antrean 50 transaksi / 23 jam sebelum kasir dipaksa sinkron. Salinan sesi offline: maksimal 24 jam (#498) |
| K7 | Penambahan SW + kode antrean lazy diterima sepanjang `perf/budget.json` tidak dilonggarkan |
| K8 | Chrome Android + desktop wajib; iOS Safari best effort |
| K9 | Mulai/akhiri shift tetap online; tutup shift diblokir selama user yang login punya entri `pending`/`syncing` |

## Keputusan tersisa

Keputusan ini tidak memblokir tahap 2-3, tetapi harus dijawab sebelum
tahap terkait selesai:

| ID | Pertanyaan | Usulan dokumen |
|---|---|---|
| S1 | Siapa boleh membuang entri konflik (tahap 4)? | Hanya manajer, wajib alasan tercatat (sudah tersirat di #319) |
| S2 | Format ekspor konflik untuk audit/pembukuan | CSV satu baris per entri: `localRef`, `clientOrderId`, alasan, total lokal vs server |
| S3 | Layar konflik tampil peringatan umur data katalog tahap 2 harus berapa jam? | 24 jam (selaras `clientCreatedAt`) |
| S4 | Tahap 6 (Transfer/Debit/QRIS statis, enkripsi PIN, Background Sync) dibuka sebagai issue? | Putuskan setelah tahap 3-4 dipakai di toko nyata; ukur dulu masalah yang muncul |

Acceptance (dari issue): dokumen disetujui pemilik, lalu issue
implementasi bertahap dibuat dari dokumen ini. Issue tahap 1-5 sudah
dibuat (#316-#320); tahap 1 dan 5 selesai. Dokumen ini menutup #244
sebagai dokumen riset dan rancangan.

> **Catatan MFA (TOTP):** Sesi yang sudah aktif tetap bekerja offline; login baru dengan akun yang mengaktifkan 2FA membutuhkan koneksi ke server untuk verifikasi kode TOTP atau backup code.
