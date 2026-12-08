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
