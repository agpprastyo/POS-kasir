# Performa: target, baseline, gerbang CI

Refs #169. Batas disimpan di `perf/budget.json` (bundle) dan `perf/lighthouserc.{landing,web}.json` (Lighthouse). Batas hanya boleh diperketat; melonggarkan butuh persetujuan pemilik.

## Target (batas keras)

| Metrik | Landing | Web (login + kasir) |
|---|---|---|
| JS awal (gzip, route pertama) | <= 90 KB | <= 300 KB |
| JS total semua chunk (gzip) | <= 90 KB | <= 500 KB |
| CSS (gzip) | <= 8 KB | <= 30 KB |
| Lighthouse mobile, performa | >= 95 | >= 85 |
| LCP (lab, mobile, 4G lambat) | <= 1,5 s | <= 2,5 s |
| TBT | <= 100 ms | <= 200 ms |
| CLS | <= 0,05 | <= 0,1 |

Target API: `GET /products` p95 <= 300 ms, checkout <= 600 ms, `GET /reports/*` 30 hari <= 800 ms, error 0% (lihat bagian Benchmark API).

## Baseline terukur (master 6cb47d5, Linux, Chromium 1255, 12 core)

Bundle (gzip, KB = 1000 byte):

| Metrik | Landing | Web |
|---|---|---|
| JS awal | 77,59 | 465,46 |
| JS total | 77,59 | 466,43 |
| CSS | 4,82 | 23,64 |

Lighthouse (mobile, simulasi 4G lambat, median 3 run):

| Metrik | Landing `/` | Web `/id/login` |
|---|---|---|
| Performa | 96 s/d 100 | 88 |
| LCP | 1438 ms | 1436 ms |
| TBT | 8 s/d 214 ms (run pertama dingin; median 9) | 457 s/d 478 ms |
| CLS | 0 | 0 |

## Batas aktif (gerbang CI)

Aturan: baseline lebih baik dari target -> batas = baseline + 10% (dibulatkan); baseline di atas target -> batas sementara = baseline + margin kecil, turun bertahap ke target lewat issue optimasi terpisah.

| Metrik | Landing | Web | Alasan |
|---|---|---|---|
| JS awal | 85,4 KB | 466 KB | Landing: 77,59 x 1,1. Web: **jauh di atas target 300**; sementara = baseline. Penyebab: `vendor-charts` (recharts, ~110 KB) dan chunk lain ikut modulepreload di index.html. Issue optimasi terpisah (lazy-load recharts). |
| JS total | 85,4 KB | 500 KB | Landing: baseline x 1,1. Web: sudah di bawah target, tetap target. |
| CSS | 5,3 KB | 26 KB | baseline x 1,1 (dibulatkan ke atas). |
| Performa | >= 95 | >= 85 | Sama target (baseline 88 di web). |
| LCP | <= 1500 ms | <= 1600 ms | Landing: baseline x 1,1 (1582) lebih longgar dari target, pakai target. Web: baseline x 1,1; target 2500 terlalu longgar. |
| TBT | <= 100 ms | <= 530 ms | Landing: sama target. Web: **jauh di atas target 200**; sementara = baseline + 10%. Turun ke 200 lewat optimasi (kurangi JS awal). |
| CLS | <= 0,05 | <= 0,1 | Baseline 0; margin 10% tak bermakna, pakai target. |

Catatan: angka lab berasal dari mesin berbeda dengan runner CI; bila CI konsisten berbeda, batas Lighthouse disesuaikan dari angka CI pertama (dicatat di PR).

## Cara kerja

- Bundle: `scripts/bundle-budget.mjs <web|landing>` membaca `<app>/dist` setelah build. "JS awal" = script + modulepreload di `index.html`; gzip level 9 via `node:zlib`. Exit 1 bila ada metrik melewati batas.
- Lighthouse: `bunx @lhci/cli` (bukan devDependency) menjalankan `vite preview` lokal, 3 run, assertion pada median run. Emulasi mobile, throttling simulasi 4G lambat (RTT 150 ms, 1,6 Mbps, CPU 4x). Laporan diunggah sebagai artifact Actions `lighthouse-web` / `lighthouse-landing` dan ringkasan tabel masuk ke Job Summary. Tidak ada upload ke temporary-public-storage.

## Menjalankan lokal

```sh
bun install --frozen-lockfile
(cd landing && bun run build) && node scripts/bundle-budget.mjs landing
(cd web && bun run build) && node scripts/bundle-budget.mjs web

# Lighthouse (butuh Chrome/Chromium; set CHROME_PATH bila tidak terdeteksi)
bunx @lhci/cli@0.16.1 autorun --config=perf/lighthouserc.landing.json
bunx @lhci/cli@0.16.1 autorun --config=perf/lighthouserc.web.json
node scripts/lhci-summary.mjs .lighthouseci   # tabel median
```

Hasil ada di `.lighthouseci/` (diabaikan git). Jalankan satu konfigurasi sekali; hapus folder itu sebelum yang lain agar median tidak tercampur.

## Mengubah batas

Perketat: ubah `limit` di `perf/budget.json` atau `assertions` di `perf/lighthouserc.*.json`, sebut baseline baru di PR. Longgarkan: perlu persetujuan pemilik.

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
