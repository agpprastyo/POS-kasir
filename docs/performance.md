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

## Baseline terukur (master b7d52c03, setelah #628, Linux, Chromium 1255, 12 core)

Bundle (gzip, KB = 1000 byte). Landing tidak diukur ulang (batas dan angka lama di `perf/budget.json`, JS awal/total 77,59, CSS 4,82):

| Metrik | v0.7.4 | Web (master b7d52c03) | Batas aktif |
|---|---|---|---|
| JS awal | 158,28 | 158,89 | 159,8 |
| JS total | 408,52 | 318,20 | 319 |
| CSS | 24,22 | 22,82 | 26 |

JS total turun 22% sejak v0.7.4 (#580, #600: recharts diganti `components/ui/charts.tsx`). JS awal 99,4% batas, JS total 99,8% batas: ruang praktis habis (lihat "Batas aktif").

Lighthouse web `/id/login` (mobile, simulasi 4G lambat, median 3 run, `perf/lighthouserc.web.json`, mesin dev 12 core dengan beban 4, dua set berurutan; per run = performa/LCP ms/TBT ms):

| Metrik | v0.7.4 | Set A | Set B | Batas aktif |
|---|---|---|---|---|
| Performa (median) | 95 | 95 | 96 | >= 85 |
| LCP (median) | 907 ms | 902 ms | 902 ms | <= 3000 ms |
| TBT (median) | 270 ms | 260 ms | 227 ms | <= 500 ms |
| CLS (median) | 0,0003 | 0,0003 | 0,0003 | <= 0,1 |
| Per run | 88/907/476, 95/902/270, 97/902/189 | 92/908/344, 96/903/211, 95/902/260 | 94/903/294, 96/902/227, 97/902/209 | |

v0.7.4 dari komentar #515 (build ulang di mesin yang sama). Run v0.8.0 (`dcb6be11`) di komentar yang sama: performa 90 dan 94, LCP 903 ms, TBT 420 dan 280 ms. Run dingin (pertama) hingga 1149 ms TBT; median 3 run meredamnya.

API (staging): **tidak diukur ulang** di perubahan ini. Staging di belakang Cloudflare Access dan tidak ada service token di mesin pengukur; angka terakhir ada di komentar #515 (`not verified`) dan laporan retest v0.8.0 (privat, hanya cek fungsional, tanpa latensi). Ukur dengan `scripts/bench-staging.sh` (lihat "Per rilis minor").

| Endpoint | p95 (ms) | Target (ms) |
|---|---|---|
| GET /products | belum diukur ulang | 300 |
| Checkout (create + pay cash) | belum diukur ulang | 600 |
| GET /reports/sales | belum diukur ulang | 800 |
| GET /reports/dashboard-summary | belum diukur ulang | 800 |

Baseline Lighthouse landing (3 run, lokal): performa 93 s/d 100, LCP 0,75 s, TBT 16 s/d 20 ms (run dingin 309), CLS 0 s/d 0,0005. CI: performa 90 s/d 100, LCP 1,39 s, TBT 0 ms (run dingin 417).

Catatan pengukuran:

- Preview tidak punya backend (`/api/*` diblokir) dan link Google Fonts dibuang dari salinan `dist` yang disajikan (`scripts/lhci-serve.sh`): permintaan font eksternal yang gagal membuat LCP simulasi loncat antar run. Font nyata tidak termasuk angka ini.
- Dulu (JS awal ~466 KB) LCP web bimodal: kadang 0,9 s, kadang 3,3 s s/d 4,0 s di runner CI karena Lighthouse tidak memangkas chunk modulepreload dari jalur FCP. Dengan JS awal ~159 KB, mode kedua tidak muncul di 12 run lokal (LCP 902 s/d 913 ms; 1056 ms di satu run dingin v0.8.0). Belum terukur di runner CI; batas LCP 2500 ms (target) memberi jauh lebih banyak ruang daripada transfer ~159 KB lewat 1,6 Mbps (~0,8 s).
- TBT run pertama (dingin) selalu lebih tinggi; karena itu gerbang memakai median 3 run.
- Angka lokal dan runner CI berbeda; gerbang CI (`ci-web.yml`) tetap penentu.

## Batas aktif (gerbang CI)

Aturan: baseline lebih baik dari target -> batas = baseline + 10% (dibulatkan); baseline di atas target -> batas sementara = baseline + margin kecil, turun bertahap ke target lewat issue optimasi terpisah.

| Metrik | Landing | Web | Alasan |
|---|---|---|---|
| JS awal | 85,4 KB | 159,8 KB | Landing: 77,59 x 1,1. Web: 158,81 KB setelah #600; batas = baseline + ~1 KB. Master b7d52c03: 158,89 (99,4%). |
| JS total | 85,4 KB | 319 KB | Landing: baseline x 1,1. Web: 317,99 KB setelah #600; batas = baseline + ~1 KB (batas tidak pernah naik). Master b7d52c03: 318,20 (99,8%). |
| CSS | 5,3 KB | 26 KB | baseline x 1,1 (dibulatkan ke atas). Web terukur 22,82. |
| Performa | >= 95 | >= 85 | Landing: target. Web: target (terukur lokal 95 s/d 96; sebelumnya sementara 78 saat JS awal 466 KB). |
| LCP | <= 1500 ms | Landing <= 2500 ms, web <= 3000 ms | Landing: target (CI 1,39 s). Web: dilonggarkan dari 2500 ke 3000 atas persetujuan owner (item 590): LCP di runner CI bimodal (~0,9 s atau 2,7 s s/d 2,8 s) dan 2500 gagal acak di PR yang tak menyentuh web; lokal 902 ms; sebelum #631 batasnya 4200. Target tetap 2500. |
| TBT | <= 100 ms | <= 500 ms | Landing: target. Web: terukur lokal median 227 s/d 260 ms (420 pada satu set mesin sibuk); sebelumnya sementara 650; **masih di atas target 200**. |
| CLS | <= 0,05 | <= 0,1 | Baseline ~0; pakai target. |

Batas bundle web sengaja tidak diubah di #515: #318 dan #319 (antrean offline, v0.9.0) butuh ruang, dan keputusan pemilik soal pemangkasan bundle masih menunggu. Batas bundle tidak pernah dinaikkan; bila PR offline melewatinya, buka issue pemangkasan, jangan longgarkan sepihak.

Sisa #179: TBT web <= 200 ms (batas 500 ms), belum di runner CI. Batas diperketat lagi setelah CI stabil beberapa run.

## Optimasi bundle web (#179 tahap 1)

Perubahan di `web/vite.config.ts`:

- `TanStackRouterVite({ autoCodeSplitting: true })`: komponen tiap route jadi chunk sendiri, dimuat saat route dibuka.
- `manualChunks` lama memakai `id.includes("react")` sehingga semua paket bernama "react*" (react-redux, react-day-picker, react-easy-crop, @tanstack/react-*) dan dependensi recharts ikut masuk `vendor-framework` / `vendor-charts` yang dipreload di `index.html`. Sekarang `vendor-framework` hanya `react`, `react-dom`, `scheduler`, `axios`, `i18next`, `react-i18next`; sisanya mengikuti graf import. Recharts dan dependensinya (redux toolkit, d3, es-toolkit) jadi chunk async yang hanya dimuat route dashboard dan reports.

| Metrik (gzip KB) | Sebelum | Sesudah |
|---|---|---|
| JS awal | 466,56 | 276,87 |
| JS total | 467,46 | 498,34 |
| CSS | 23,84 | 23,84 |

JS total naik karena pemisahan chunk (overhead per chunk), masih di bawah batas 500. Sisa: batas Lighthouse web (performa, LCP, TBT) belum diperketat; tunggu hasil CI stabil 3 run.

Angka lab runner CI berbeda dari mesin lokal; batas Lighthouse web diukur dari runner CI.

## Optimasi bundle web (#179 tahap 2)

Refs #179. Titik awal: master b8fdd61 (JS awal 265,59 KB, JS total 452,28 KB; `recharts` sudah async sejak tahap 1, chunk `charts` 102,9 KB tidak ada di JS awal; diperiksa: hanya `DashboardCharts` dan `components/reports/*` yang mengimpor recharts, dan `index.html` hanya memuat `index` + `vendor-framework`).

Hasil analisis graf import chunk `index` (entry): `index` menampung `zod`, `date-fns` (seluruh locale), `radix-ui` (barrel, lewat `ui/button`), `lucide-react` (barrel), generated API client, locale i18n. Perubahan yang berhasil:

- `web/src/components/ui/{button,badge,breadcrumb,button-group,item,sidebar}.tsx`: `Slot` diimpor dari `@radix-ui/react-slot` (sudah dependensi) bukan barrel `radix-ui`. Barrel menarik 30+ primitif Radix (select, menu, slider, scroll-area, tooltip) ke chunk awal lewat `ErrorPage` -> `Button`.
- `web/src/lib/utils.ts`: `date-fns/format`, `date-fns/locale/en-US`, `date-fns/locale/id` bukan `date-fns` dan `date-fns/locale` (membuang ~100 locale lain dari chunk awal).

Dicoba dan dibuang (tidak ada keuntungan atau regresi): memisahkan `loader` ke chunk route (`autoCodeSplitting` grouping `["component","loader"]`: JS awal -0,7 KB tetapi total +0,4 KB), menghapus manualChunks `main`/`app` (JS awal naik ke 342 KB), melompati barrel pada analisis `reach` (sama).

| Metrik (gzip KB) | Master b8fdd61 | Sesudah | Batas lama | Batas baru |
|---|---|---|---|---|
| JS awal | 265,59 | 222,84 | 270 | 225 |
| JS total | 452,28 | 451,48 | 455 | 453 |
| CSS | 24,32 | 24,32 | 26 | 26 |

Lighthouse lokal (mobile, 3 run, median, mesin dev; bukan runner CI): performa 93, LCP 906 ms, TBT 330 ms, CLS 0,002. Batas Lighthouse web belum diperketat karena angka runner CI belum diukur stabil.

Sisa #179 (belum selesai): TBT <= 200 ms, LCP <= 2,5 s, performa >= 85 di runner CI, dan batas Lighthouse = target. Kandidat berikutnya: `zod` (240 KB mentah) dan `shared` di chunk awal lewat `lib/api/errors.ts`, `tailwind-merge`, `sonner`.

## Optimasi bundle web (#179 tahap 3)

Refs #179. JS awal turun karena `zod` keluar dari chunk awal: validator `validateSearch` di route stub (sebelumnya schema zod; route stub selalu di chunk awal) diganti validator polos di `web/src/lib/searchParams.ts`, `apiErrorMessage` tidak lagi mem-parse envelope zod, dan `activity-logs` tidak lagi mengimpor schema enum shared (loader route memuat modul itu ke chunk awal). `i18next-browser-languagedetector` diganti detektor inline di `lib/i18n.ts` (jalur -> localStorage -> navigator, kunci `i18nextLng` yang sama) dan dependensinya dihapus.

| Metrik (gzip KB) | Sebelum | Sesudah | Batas lama | Batas baru |
|---|---|---|---|---|
| JS awal | 211,80 | 185,01 | 213,1 | 186 |
| JS total | 447,18 | 442,81 | 448 | 446,5 |
| CSS | 24,05 | 24,05 | 26 | 26 |

Total hanya turun sedikit karena `zod` pindah ke chunk `app`, bukan hilang. Dicoba dan dibuang: opsi terser tambahan (`ecma`/`module`/`unsafe_*`, hasil identik), `cn()` tanpa `tailwind-merge` (-8,3 KB tetapi override kelas Tailwind bergantung urutan stylesheet, bukan urutan kelas; risiko regresi visual).

Sisa #179: TBT <= 200 ms, LCP <= 2,5 s, performa >= 85 di runner CI, dan batas Lighthouse = target (perlu run CI). Kandidat berikutnya: `tailwind-merge`, `sonner`, `date-fns` di chunk `app`.

## Optimasi bundle web (#383)

Refs #383. Memberi ruang untuk tahap offline tanpa mengubah perilaku. Titik awal: master 17fe0e5 (JS awal 185,64 KB, JS total 445,37 KB).

- `axios` diganti klien `fetch` minimal `web/src/lib/api/http.ts` (get/post/put/patch/delete, `params`, `headers`, `FormData`, `credentials: "include"`, `response.{status,data,headers}`, `HttpError` dengan `response`, interceptor 401 -> `/{locale}/login` tetap). Error jaringan = `HttpError` tanpa `response` (dipakai `isNetworkError`). `vendor-framework` turun 97,43 -> 83,86 KB. Tidak ada timeout, abort, progres upload, retry, atau cookie XSRF; dipakai nol tempat. Dependensi `axios` dihapus.
- `slimDeps` (`vite.config.ts`, build saja) mengganti modul mati: ekspor JSON schema zod (`toJSONSchema` tidak dipakai; ~7 KB gzip di chunk `app`), `@tanstack/devtools-event-client` (devtools hanya dev), dan `normalize-wheel` (UA sniffing; react-easy-crop hanya membaca `pixelY`, logikanya disalin utuh).

| Chunk (gzip KB) | Sebelum | Sesudah |
|---|---|---|
| `vendor-framework` | 97,43 | 83,86 |
| `index` | 88,54 | 88,93 |
| `app` | 149,51 | 142,39 |
| `charts` | 102,93 | 102,93 |
| `route-reports` | 4,48 | 4,49 |
| `login` | 1,73 | 1,73 |
| `offline` | 1,00 | 0,99 |
| **JS awal** | 185,64 | 172,49 |
| **JS total** | 445,37 | 425,10 |

Batas baru: JS awal 173,5 (lama 186), JS total 426,1 (lama 446,5). Dicoba dan dibuang: `target` esnext (tidak ada beda), split locale JSON per bahasa (id/en masing-masing ~8,5 KB gzip, tetapi memuat bahasa aktif secara async mengubah render awal: bukan perubahan tanpa perilaku).

## Optimasi bundle web (#411)

Refs #411. Memberi ruang >= 5 KB gzip untuk offline checkout (#403, #404) tanpa mengubah perilaku. Titik awal: master 84d677a (JS awal 172,52 KB, JS total 425,24 KB).

- `sonner` (~10 KB gzip) keluar dari chunk awal: semua pemanggil memakai `web/src/lib/toast.ts` (antrean sampai `Toaster` terpasang, lalu `import("sonner")`), `Toaster` di-lazy di `__root.tsx`, dan `manualChunks` menaruh keduanya di chunk `toast`. Toast pertama muncul setelah chunk `toast` termuat (sekali, setelah first paint).
- `slimDeps` mengganti `victory-vendor/es/d3-scale.js` dengan ekspor `scaleBand`/`scaleLinear`/`scalePoint`: recharts memakai `import * as d3Scales` sehingga seluruh d3-scale ikut; tidak ada `scale` prop di grafik repo. Chunk `charts` 102,93 -> 95,22 KB.

| Metrik (gzip KB) | Sebelum | Sesudah | Batas lama | Batas baru |
|---|---|---|---|---|
| JS awal | 172,52 | 163,37 | 173,5 | 168,5 |
| JS total | 425,24 | 419,08 | 426,1 | 424,1 |
| CSS | 24,08 | 24,08 | 26 | 26 |

Ruang: JS awal 5,13 KB, JS total 5,02 KB (angka sesudah rebase ke master 6c53a12+). Dicoba dan dibuang: `target` es2022 (tanpa beda), `date-fns`/`react-day-picker` di chunk `app` (route-only, tidak masuk JS awal).

## Cara kerja

- Bundle: `scripts/bundle-budget.mjs <web|landing>` membaca `<app>/dist` setelah build. "JS awal" = script + modulepreload di `index.html`; gzip level 9 via `node:zlib`. Exit 1 bila ada metrik melewati batas. Pada >= 97% batas (masih lolos) skrip mencetak `::warning::` (metrik, nilai/batas, persen) dan menambah ringkasan Job Summary; buka issue pemangkasan, batas tidak dilonggarkan. Cek mandiri: `node scripts/bundle-budget.mjs --self-test` (jalan di CI web).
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

## Per rilis minor

Dijalankan sebelum tag `vX.Y.0` (dan boleh pada patch bila bundle berubah). Satu orang, satu mesin, satu sesi, supaya angka sebanding.

1. Bangun dari commit rilis, ukur bundle: `(cd web && bun run build) && node scripts/bundle-budget.mjs web` (juga `landing`).
2. Lighthouse web: hapus `.lighthouseci`, jalankan `bunx @lhci/cli@0.16.1 autorun --config=perf/lighthouserc.web.json --assert.aggregationMethod=median`, baca `node scripts/lhci-summary.mjs .lighthouseci`. Dua set berurutan bila mesin sibuk; catat beban mesin.
3. API dari mesin Asia ke staging (menulis data staging; saat tidak ada deploy): `CF_ACCESS_CLIENT_ID=... CF_ACCESS_CLIENT_SECRET=... E2E_ADMIN_PASSWORD=... sh scripts/bench-staging.sh`. Tanpa service token, tulis "belum diukur ulang"; jangan mengakali Cloudflare Access.
4. Bangun rilis sebelumnya dari `git archive <tag-sebelumnya>` di mesin yang sama untuk kolom pembanding; atau pakai tabel rilis sebelumnya bila mesin sama.
5. Tulis tabel di issue/PR rilis: metrik, sekarang, batas, rilis sebelumnya, delta. Tandai metrik yang memburuk > 10% dan beri sebabnya (derau mesin atau kode).
6. Perketat: tiap batas yang terukur lebih baik dengan margin diturunkan (Lighthouse di `perf/lighthouserc.web.json`; bundle di `perf/budget.json` bila tidak ada pekerjaan yang butuh ruang), lalu sinkronkan "Baseline terukur" dan "Batas aktif" di dokumen ini. Tidak pernah dilonggarkan.

## Mengubah batas

Perketat: ubah `limit` di `perf/budget.json` atau `assertions` di `perf/lighthouserc.*.json`, sebut baseline baru di PR. Longgarkan: perlu persetujuan pemilik.

## Benchmark API

`scripts/bench-api.ts` (bun, tanpa dependensi) login sebagai demo admin, lalu 10 klien bersamaan (masing-masing sesi sendiri) menjalankan 30 iterasi: `GET /products`, checkout (`POST /orders` + `POST /orders/:id/pay/manual`, tunai), `GET /reports/sales` dan `GET /reports/dashboard-summary` (rentang 30 hari). Melapor p50/p95 mentah/net p95/p99, throughput, dan tingkat error per endpoint, plus satu baris RTT (p50 `GET /healthz`). Net p95 = p95 mentah - RTT x request berurutan per alur (lokal RTT ~ 0, jadi net p95 ~ p95). Exit 1 bila net p95 melewati target di `perf/api-budget.json` atau ada request gagal. Batas hanya boleh diperketat; melonggarkan butuh persetujuan pemilik.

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

Env opsional: `BENCH_URL`, `BENCH_ORIGIN` (header `Origin`, wajib masuk `CORS_ORIGIN` API; default `http://localhost:5173` lokal, `staging-api-` diganti `staging-app-` di host staging), `BENCH_CLIENTS` (10), `BENCH_ITERATIONS` (30), `BENCH_DELAY_MS` (0; jeda tiap klien antar iterasi, mis. `BENCH_CLIENTS=2 BENCH_DELAY_MS=1000` agar tetap di bawah rate limit), `CF_ACCESS_CLIENT_ID` + `CF_ACCESS_CLIENT_SECRET` (header service token Cloudflare Access untuk staging).

Dari mesin Asia ke staging (menulis data staging; jalankan hanya saat tidak ada deploy), satu perintah:

`CF_ACCESS_CLIENT_ID=... CF_ACCESS_CLIENT_SECRET=... E2E_ADMIN_PASSWORD=... sh scripts/bench-staging.sh`

Skrip itu mengisi `BENCH_URL` staging, `BENCH_CLIENTS=1`, `BENCH_DELAY_MS=3000`, `BENCH_INFO_ONLY=0`, dan exit 1 bila salah satu dari tiga env itu kosong.

Keamanan data:

- Skrip menulis data (order, stok, satu produk uji `E2E-bench-*` yang di-soft-delete di akhir; shift dibuka hanya bila belum ada dan ditutup lagi). Order lunas tetap ada, jadi hanya jalankan terhadap DB lokal atau staging.
- `BENCH_URL` selain `localhost`/`127.0.0.1`/`[::1]` atau host berawalan `staging-` ditolak (exit 2), jadi produksi tidak bisa terpukul.
- Secara lokal skrip mengirim `CF-Connecting-IP` acak per request agar rate limit 120 req/60 s per IP tidak ikut terukur. Di staging header itu ditimpa edge Cloudflare, sehingga rate limit akan muncul sebagai error 429; naikkan limit staging atau pakai aturan khusus sebelum mengukur di sana.
- DB lokal makin besar tiap run (`/reports/sales` dan `/reports/dashboard-summary` membaca semua order lunas): hapus `api/.wrangler/state` untuk baseline yang sebanding.

### Menjalankan di CI (staging, #516)

Workflow `.github/workflows/bench-api.yml` ("Bench API (staging)") menjalankan `scripts/bench-api.ts` terhadap `https://staging-api.lokakas.id` dengan batas `perf/api-budget.json`. Tidak jalan per PR: hanya `workflow_dispatch`, tanpa jadwal (Bot Fight Mode berlaku se-zona; jendela tanpa pengawas akan membuka produksi, dan run cron pertama tidak bisa diamati). Jalankan hanya saat tidak ada deploy berjalan (lihat `docs/operations.md`):

```sh
gh workflow run bench-api.yml --ref <branch>      # opsional: -f iterations=30 -f delay_ms=3000
gh run watch
```

- 1 klien (`BENCH_CLIENTS=1`) dan `BENCH_DELAY_MS=3000` (input `delay_ms`): satu iterasi = 5 request, jadi di bawah rate limit 120 req/60 s dan login 10/60 s. Jangan menurunkan `delay_ms` tanpa alasan; run kena HTTP 429 gagal (latensi tidak representatif).
- Secret sama dengan job `smoke-staging` (tidak ada secret baru): `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, `E2E_ADMIN_PASSWORD` (environment `staging`), `CF_BOTFIGHT_TOKEN` (repo). Bot Fight Mode dimatikan lewat `scripts/cf-botfight.sh off` sebelum bench dan dipulihkan lewat step `if: always()`; `concurrency: cf-bfm-toggle` dibagi dengan job smoke. Detail dan risiko: `docs/operations.md`.
- Data: satu produk `E2E-bench-*` (soft-delete di akhir) dan order lunas; shift dibuka hanya bila belum ada dan ditutup lagi. Skrip menolak host selain `localhost`/`127.0.0.1`/`[::1]` atau hostname berawalan `staging-` dan berakhiran `.lokakas.id`. Gagal membersihkan (akhiri shift atau hapus produk) dicatat sebagai `::warning::` dan tidak menggagalkan run; cek produk `E2E-bench-*` sisa di staging.
- Hasil: tabel di Job Summary run (kolom `p95 raw`, `net p95`, `net p95 limit`; status `ok`, `over limit (info)` untuk latensi di atas batas, `errors (info)` bila ada request gagal; baris RTT = `info`) dan artifact `bench-api-<run_id>` (`bench-api-results.md`, simpan 30 hari). Repo ini PUBLIK: summary dan artifact dapat dibaca siapa saja (artifact lewat GitHub login); isinya hanya angka latensi, tanpa token atau password. Lokal RTT tidak dikurangi (net p95 = p95 mentah). **Hanya informatif**: job di CI tidak gagal karena batas terlewati (`BENCH_INFO_ONLY=1`): net p95 di atas batas jadi status `over limit (info)` + anotasi `::warning::`, request gagal atau HTTP 429 juga hanya peringatan. Job gagal hanya bila skrip/infrastruktur error (login, produk uji, probe RTT) atau satu endpoint tidak punya satu pun request sukses. Lokal (tanpa `BENCH_INFO_ONLY`) exit 1 tetap berlaku bila net p95 melewati batas, ada request gagal, atau HTTP 429.
- Cara membaca: runner jauh dari staging Asia, jadi angka dipakai untuk tren antar run (bandingkan tabel Job Summary/artifact `bench-api-<run_id>` dengan run sebelumnya), bukan sebagai gerbang. Keputusan rilis memakai bench lokal dari Asia (bagian di atas).
- Net p95 (kenapa): runner GitHub ada di westus2, staging di Asia, jadi tiap request membawa RTT internet sekitar +670 ms (`GET /products` p50 94 ms dari mesin pemilik, 764 ms di CI). Batas di `perf/api-budget.json` hanya masuk akal di dekat edge. Skrip mengukur RTT dulu (p50 dari 10x `GET /healthz`, jeda `BENCH_DELAY_MS`), lalu net p95 = p95 mentah - RTT x jumlah request berurutan satu alur (GET = 1, checkout = 2: `POST /orders` + `POST /orders/:id/pay/manual`). Batas dibandingkan dengan net p95; kolom p95 mentah tetap ada dan sudah termasuk RTT internet. Batas tidak dilonggarkan.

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

## Pangkas bundle web (#580)

Refs #580. Titik awal: master ae9cb05b (JS awal 159,16 KB, JS total 411,44 KB, 97,0% batas).

- `DateRangePicker` memakai dua `<input type="date">` + preset; `react-day-picker`, `date-fns` dan stub `slimDeps`-nya hilang (komponen `calendar.tsx` dihapus).
- `ScrollArea` Radix diganti `overflow-y-auto` di `CartContent`/`ProductGrid`.
- Stub recharts baru: `JavascriptAnimate` (grafik langsung render frame akhir), `Trapezoid`, `Cross`, `Symbols` (hanya ikon legenda `square`), `Label`/`LabelList`, `util/Events` (`eventemitter3`, `syncId`), `react-is`; stub zod `memoizer`. Pola terlarang ditambahkan ke `src/lib/build-stubs.test.ts`.
- 7 kunci locale tak terpakai dihapus.

| Metrik (gzip KB) | Sebelum | Sesudah | Batas lama | Batas baru |
|---|---|---|---|---|
| JS awal | 159,16 | 159,15 | 168,5 | 168,5 |
| JS total | 411,44 | 384,21 | 424,1 | 385,2 |

## Pangkas bundle web tahap 2 (#600)

Refs #600. Titik awal: master e58fdb62 (JS awal 159,15 KB, JS total 384,21 KB, 99,7% batas).

- `recharts` (dan `@reduxjs/toolkit`, `immer`, `d3-*`, `es-toolkit`, `reselect`, `react-redux`) diganti `components/ui/charts.tsx` (`BarChart`, `PieChart`, SVG kecil tanpa dependensi). Chunk `charts` 68,92 -> 3,22 KB. Tooltip tetap jalan dengan hover dan tombol panah; nama kelas `recharts-*` dipertahankan untuk selector e2e dan `styles.css`.
- Dihapus karena tak ada pemakai lagi: semua stub recharts/d3/es-toolkit/react-is di `vite.config.ts`, `src/lib/decimal-lite.ts`, `components/ui/chart.tsx` (shadcn, tanpa pemakai), pola recharts di `build-stubs.test.ts`.

| Metrik (gzip KB) | Sebelum | Sesudah | Batas lama | Batas baru |
|---|---|---|---|---|
| JS awal | 159,15 | 158,81 | 168,5 | 159,8 |
| JS total | 384,21 | 317,99 | 385,2 | 319 |

## Pangkas bundle web tahap 3 (#652)

Refs #652. Titik awal: master (JS awal 159,27 KB, JS total 318,93 KB). Tanpa fitur yang dihapus.

- `ErrorPage`, `ForbiddenPage`, `NotFoundPage` (impor eager) dan `ui/sonner` memakai impor ikon dalam (`lucide-react/dist/esm/icons/*`, tipe di `src/lucide-icons.d.ts`); impor barrel menarik ~1600 ikon ke chunk `index`.
- Stub baru: `@tanstack/pacer-lite` throttler (hanya devtools), `@tanstack/query-core` `infiniteQueryBehavior` (tak ada pemakai), `tslib` (hanya `__assign`/`__rest`/`__spreadArray`/`__extends` yang dipakai), shim `use-sync-external-store` (React 19 sudah punya `useSyncExternalStore`).
- `slimDeps` membuang jalur JIT `new Function` zod (parser interpretasi sama hasilnya) dan metode prototipe zod tanpa pemakai (`ZOD_UNUSED_METHODS`, dijaga `build-stubs.test.ts`).
- `CustomerPicker` memakai Popover + listbox (pola `ui/combobox.tsx`) dan `cmdk` beserta `ui/command.tsx` dihapus; pencarian tetap sisi server, perilaku sama (panah/Enter, baris tamu, tambah pelanggan, centang).

| Metrik (gzip KB) | Sebelum | Sesudah |
|---|---|---|
| JS awal | 159,27 | 154,51 |
| JS total | 318,93 | 309,47 |

## Pangkas bundle web tahap 4 (#676)

Refs #676. Titik awal: master (JS awal 154,96 KB, JS total 310,28 KB / 97,3% batas 319 KB). Tanpa fitur yang dihapus.

- `sonner` (~10,22 KB gz) diganti store pub/sub ringan di `src/lib/toast.ts` + `<Toaster />` di `src/components/ui/sonner.tsx` (tetap mempertahankan atribut `data-sonner-toast`, antrean sebelum mount, `id`, `duration`, `description`, `style`, `action`, `dismiss`, `promise`). Chunk `toast` 10,22 → 1,10 KB gz.
- `react-easy-crop` (~8,2 KB gz) diganti cropper pointer-drag + zoom native di `src/components/common/ImageCropperDialog.tsx` (tipe `Area` dipindah ke `src/lib/utils.ts`). Stub `normalize-wheel` yang hanya dipakai `react-easy-crop` dihapus dari `vite.config.ts`.
- Batas `totalJsKb` di `perf/budget.json` diperketat 319 → 305 KB gz (tetap memberi ruang ~9 KB untuk tahap offline `#318`/`#319`).

| Metrik (gzip KB) | Sebelum | Sesudah | Batas lama | Batas baru |
|---|---|---|---|---|
| JS awal | 154,96 | 154,95 | 159,8 | 159,8 |
| JS total | 310,28 | 295,76 | 319 | 305 |
