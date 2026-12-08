# Performa

Refs #169.

## Benchmark API

`scripts/bench-api.ts` (bun, tanpa dependensi) login sebagai demo admin, lalu 10 klien bersamaan (masing-masing sesi sendiri) menjalankan 30 iterasi: `GET /products`, checkout (`POST /orders` + `POST /orders/:id/pay/manual`, tunai), `GET /reports/sales` dan `GET /reports/dashboard-summary` (rentang 30 hari). Melapor p50/p95/p99, throughput, dan tingkat error per endpoint. Exit 1 bila p95 melewati target di `perf/api-budget.json` atau ada request gagal. Batas hanya boleh diperketat; melonggarkan butuh persetujuan pemilik.

### Menjalankan (lokal, `wrangler dev` + D1 lokal ter-seed)

```bash
bun install --frozen-lockfile
cd api
rm -rf .wrangler/state                      # DB lokal bersih
bun run db:migrate:local
bun run db:seed:local
node scripts/create-admin.mjs --email admin@example.com --password passwordrahasia
npx wrangler dev --port 8787 --var BETTER_AUTH_SECRET:bench-local-secret-0123456789abcdef &
cd ..
bun scripts/bench-api.ts                    # BENCH_URL default http://localhost:8787
```

Env opsional: `BENCH_URL`, `BENCH_CLIENTS` (10), `BENCH_ITERATIONS` (30), `CF_ACCESS_CLIENT_ID` + `CF_ACCESS_CLIENT_SECRET` (header service token Cloudflare Access untuk staging).

Keamanan data:

- Skrip menulis data (order, stok, satu produk uji `E2E-bench-*` yang di-soft-delete di akhir; shift dibuka hanya bila belum ada dan ditutup lagi). Order lunas tetap ada, jadi hanya jalankan terhadap DB lokal atau staging.
- `BENCH_URL` selain `localhost`/`127.0.0.1`/`[::1]` atau host berawalan `staging-` ditolak (exit 2), jadi produksi tidak bisa terpukul.
- Secara lokal skrip mengirim `CF-Connecting-IP` acak per request agar rate limit 120 req/60 s per IP tidak ikut terukur. Di staging header itu ditimpa edge Cloudflare, sehingga rate limit akan muncul sebagai error 429; naikkan limit staging atau pakai aturan khusus sebelum mengukur di sana.
- DB lokal makin besar tiap run (`/reports/sales` dan `/reports/dashboard-summary` membaca semua order lunas): hapus `api/.wrangler/state` untuk baseline yang sebanding.

### Baseline (lab, `wrangler dev` lokal, Linux 12 core, DB seed bersih, 10 klien x 30 iterasi)

| Endpoint | Request | p50 (ms) | p95 (ms) | p99 (ms) | Throughput (req/s) | Error | Target p95 (ms) | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| GET /products | 300 | 80 | 149 | 167 | 12.1 | 0% | 300 | ok |
| Checkout (create + pay cash) | 300 | 458 | 877 | 890 | 12.1 | 0% | 600 | **gagal** |
| GET /reports/sales | 300 | 103 | 136 | 142 | 12.1 | 0% | 800 | ok |
| GET /reports/dashboard-summary | 300 | 77 | 127 | 176 | 12.1 | 0% | 800 | ok |

Dua run berikutnya di DB yang sama (sudah berisi 300 lalu 600 order lunas): checkout p95 740 dan 713 ms, `GET /reports/sales` p95 192 dan 231 ms, lainnya masih jauh di bawah target. Angka lab untuk mencegah regresi, bukan prediksi jaringan Indonesia nyata.

Temuan: checkout melewati target 600 ms (p95 sekitar 710-880 ms); sisanya lolos dengan margin lebar. `GET /reports/sales` tidak memakai `startDate`/`endDate` dan mengembalikan semua order lunas tanpa batas, sehingga lambat seiring data tumbuh. Batas sementara checkout di `perf/api-budget.json` tetap 600 ms (target issue), jadi benchmark gagal sampai optimasi checkout masuk.

## Optimasi checkout

Refs #173. Checkout = `POST /orders` + `POST /orders/:id/pay/manual` (tunai).

### Perubahan (`api/src/routes/orders.ts`)

Query D1 per checkout satu item, tidak termasuk sesi login dan idempotency (2 query: klaim, simpan hasil; tak berubah):

| Langkah | Sebelum | Sesudah |
|---|---:|---:|
| `POST /orders`: baca produk + opsi | 1 per produk + 1 per opsi, berurutan | 1 `db.batch` (semua dalam satu roundtrip) |
| `POST /orders`: shift terbuka | 1 SELECT | subquery di INSERT order (0 roundtrip) |
| `POST /orders`: tulis stok + riwayat + order + item + opsi | 1 batch | 1 batch (tak berubah), `RETURNING` pada INSERT order |
| `POST /orders`: baca ulang order | 1 SELECT | 0 (dari `RETURNING`) |
| `POST /orders/:id/pay/manual`: baca order lalu UPDATE | 2 | 1 UPDATE bersyarat (status, kas >= total, kembalian dihitung di SQL) |

Roundtrip D1 (di luar sesi/idempotency): buat order 3 + N produk + M opsi -> 2; bayar 2 -> 1. Pesan error/status HTTP tidak berubah: bila UPDATE bayar tidak cocok, order dibaca untuk memilih 404/400/409 persis seperti sebelumnya. Stok tetap dijaga trigger DB (rollback seluruh batch bila minus), `cost_price_at_sale` dan riwayat stok tetap ditulis dalam batch yang sama, klaim/fencing idempotency (#151) tidak disentuh, log aktivitas tetap lewat `waitUntil`.

Indeks: tidak ada migrasi. `order_items(order_id)`, `order_item_options(order_item_id)`, `stock_history(product_id)` sudah ada (0001); `products.id`, `orders.id`, dan kunci idempotency adalah primary key. Tabel `shifts` kecil, jadi pencarian shift terbuka tidak butuh indeks `status` sendiri.

### Hasil (lab, `wrangler dev` lokal, DB bersih tiap run, 10 klien x 30 iterasi)

Kondisi lab tidak stabil (beban mesin 3-15 pada 12 core; berbagi dengan agen lain), jadi dua set run dicatat. Set 1: tiga run berurutan sebelum, lalu tiga sesudah. Set 2: sebelum/sesudah berselang-seling.

| Run | Checkout p50 sebelum (ms) | p95 sebelum | p99 sebelum | p50 sesudah | p95 sesudah | p99 sesudah |
|---|---:|---:|---:|---:|---:|---:|
| Set 1, run 1 | 469 | 753 | 779 | 313 | **363** | 389 |
| Set 1, run 2 | 409 | 858 | 1065 | 514 | 607 | 617 |
| Set 1, run 3 | 422 | 723 | 1143 | 534 | 806 | 828 |
| Set 2, run 1 | 559 | 1001 | 1258 | 302 | 723 | 758 |
| Set 2, run 2 | 335 | 1023 | 1079 | 411 | 788 | 888 |
| Set 2, run 3 | 439 | 851 | 1025 | 431 | 926 | 1095 |

Error 0% di semua run. p95 median: sebelum 858 ms, sesudah 723 ms (sekitar -16%); p50 median sekitar 420 -> 430 ms (tak berubah berarti).

### Status: target 600 ms BELUM tercapai

Hanya 1 dari 6 run sesudah di bawah 600 ms (run itu terjadi saat mesin idle); target tidak dilonggarkan. Penyebab sisa, berdasarkan pengukuran:

- Satu klien saja (`BENCH_CLIENTS=1`, 100 iterasi, sebelum dan sesudah): checkout p50 sekitar 40 ms, p95 66-76 ms. Latensi ~10x lipat hanya muncul dengan 10 klien bersamaan, jadi sisa waktu adalah antrean pada satu isolat `wrangler dev`/miniflare (satu proses workerd, SQLite lokal serial) dan CPU, bukan jumlah query. Query yang dibuang sudah murah di D1 lokal, sehingga penghematannya kecil dibanding antrean.
- Per request masih ada autentikasi better-auth (`createAuth` membangun instance baru dan membaca sesi + user dari D1 pada setiap request, termasuk dua kali per checkout) serta hashing body, klaim, dan simpan hasil idempotency (2 query D1 dan 1 SHA-256 per request, dua request per checkout). Itu di luar berkas yang boleh diubah di tugas ini.
- Langkah lanjutan yang disarankan: `session.cookieCache` better-auth (menghapus 2 query per request, kandidat terbesar), dan ukur ulang di staging D1 nyata (angka lokal bukan D1).
