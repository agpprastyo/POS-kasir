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

Lighthouse (mobile, simulasi 4G lambat, 3 run; lokal = mesin dev 12 core, CI = runner GitHub ubuntu-latest):

| Metrik | Landing `/` | Web `/id/login` |
|---|---|---|
| Performa | lokal 93 s/d 100, CI 90 s/d 100 | lokal 87 s/d 90, CI 80 s/d 99 |
| LCP | lokal 0,75 s, CI 1,39 s | lokal 0,9 s, CI **0,91 s atau 3,3 s s/d 4,0 s** (dua mode) |
| TBT | lokal 16 s/d 20 ms (run dingin 309), CI 0 ms (run dingin 417) | lokal 400 s/d 460 ms, CI 93 s/d 583 ms |
| CLS | 0 s/d 0,0005 | 0 s/d 0,006 |

Catatan pengukuran:

- Preview tidak punya backend (`/api/*` diblokir) dan link Google Fonts dibuang dari salinan `dist` yang disajikan (`scripts/lhci-serve.sh`): permintaan font eksternal yang gagal membuat LCP simulasi loncat antar run. Font nyata tidak termasuk angka ini.
- LCP web bimodal. Kadang Lighthouse memangkas chunk modulepreload dari jalur FCP (0,9 s), kadang tidak (3,3 s). Mode kedua yang realistis: ~490 KB gzip lewat 1,6 Mbps = ~2,4 s transfer saja. Jadi target LCP web 2,5 s tak tercapai selama JS awal ~465 KB; kuncinya mengurangi JS awal.
- TBT run pertama (dingin) selalu lebih tinggi; karena itu gerbang memakai median 3 run.

## Batas aktif (gerbang CI)

Aturan: baseline lebih baik dari target -> batas = baseline + 10% (dibulatkan); baseline di atas target -> batas sementara = baseline + margin kecil, turun bertahap ke target lewat issue optimasi terpisah.

| Metrik | Landing | Web | Alasan |
|---|---|---|---|
| JS awal | 85,4 KB | 466 KB | Landing: 77,59 x 1,1. Web: **jauh di atas target 300**; sementara = baseline. Penyebab: `vendor-charts` (recharts, ~110 KB) dan chunk lain ikut modulepreload di index.html. Issue optimasi terpisah (lazy-load recharts). |
| JS total | 85,4 KB | 500 KB | Landing: baseline x 1,1. Web: sudah di bawah target, tetap target. |
| CSS | 5,3 KB | 26 KB | baseline x 1,1 (dibulatkan ke atas). |
| Performa | >= 95 | >= 78 | Landing: target. Web: **di bawah target 85** pada runner CI (0,80 s/d 0,85); sementara 78. |
| LCP | <= 1500 ms | <= 4200 ms | Landing: target (CI 1,39 s). Web: **jauh di atas target 2500**; sementara di atas run CI terburuk (4,03 s). |
| TBT | <= 100 ms | <= 650 ms | Landing: target. Web: **jauh di atas target 200**; sementara di atas run CI terburuk (583 ms). |
| CLS | <= 0,05 | <= 0,1 | Baseline ~0; pakai target. |

Batas web LCP/TBT/performa diturunkan bertahap ke target lewat issue optimasi (kurangi JS awal: lazy-load recharts, pecah chunk framework).

Angka lab runner CI berbeda dari mesin lokal; batas Lighthouse web diukur dari runner CI.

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

Hasil ada di `.lighthouseci/` dan salinan dist di `.lhci-dist/` (diabaikan git). Jalankan satu konfigurasi sekali; hapus folder itu sebelum yang lain agar median tidak tercampur.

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
