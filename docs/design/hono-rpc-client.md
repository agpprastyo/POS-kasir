# Evaluasi Hono RPC (`hc<AppType>`) vs Klien API Manual (#399)

## Ringkasan & Keputusan

**Keputusan: NO-GO untuk migrasi penuh ke `hc<AppType>`.**  
**Rekomendasi: perketat klien manual (`web/src/lib/api/http.ts` + `client.ts`) dengan tipe `z.infer` dari `@lokakas/shared`.**

Alasan utama:
1. Kontrak sudah dibagi lewat `@lokakas/shared` (`zod`), sementara `api/src/routes/*` memakai **16 modul terpisah** yang di-mount secara imperatif (tidak di-chain) di `api/src/app.ts`.
2. `ok()` dan `fail()` di `api/src/lib/response.ts` menerima `status: ContentfulStatusCode = 200 | 400`, sehingga tipe respons Hono RPC melebar menjadi union status non-literal kecuali kedua helper diubah atau tiap route memanggil `c.json(body, 200)` literal.
3. `@hono/zod-validator` belum menjadi dependensi di `api/package.json` dan `hono` belum ada di `web/package.json`. Menambah `hc` menambah ~1,7 KB gzip runtime (plus risiko type-instantiation berat saat 16 router di-chain).
4. `tsc --noEmit` di `api` sudah **11,15 s** dan di `web` **4,57 s**; men-chain seluruh 16 modul route ke satu `AppType` berpotensi memperpanjang waktu `tsc` di `api` dan `web` serta memicu galat *type instantiation is excessively deep*.

## Pengukuran Baseline (`master` @ `2e06ecd`)

| Metrik | Nilai terukur | Catatan |
|---|---:|---|
| `api` `tsc --noEmit` | `11.150 ms` | Tanpa `AppType` ter-chain |
| `web` `tsc --noEmit` | `4.571 ms` | Klien `http.ts` manual |
| `hono/client` (`client.js`) | `5.027 B` raw / `1.681 B` gzip | Belum termasuk tipe `AppType` & `zod-validator` |
| Budget bundle `web` (`perf/budget.json`) | `initialJsKb <= 159.8`, `totalJsKb <= 305`, `cssKb <= 26` | Margin `initialJsKb` sangat ketat (~0,9 KB) |
| Jumlah router di `api/src/app.ts` | 16 file (`app.route(...)` terpisah) | `products.ts` sendiri punya 10 endpoint |

## Analisis Kendala `products.ts`

1. **Chaining & `AppType`**  
   Semua handler di `api/src/routes/products.ts` (10 handler) dan `api/src/app.ts` (16 `app.route(...)`) ditulis sebagai statement terpisah, bukan ekspresi berantai (`new Hono().get(...).post(...)`). Hono RPC hanya menginferensi tipe dari nilai balik ekspresi berantai.
2. **Helper respons (`api/src/lib/response.ts`)**  
   ```ts
   export function ok<T>(c: Context, data: T, message = "Success", status: ContentfulStatusCode = 200) {
     return c.json({ success: true, message, data } as Envelope<T>, status);
   }
   ```
   Parameter `status` bertipe lebar (`ContentfulStatusCode`). Pada `hc`, ini membuat `res.status` dan `InferResponseType` kehilangan diskriminasi status literal (200/201/400/404) kecuali diubah menjadi generic `<S extends ContentfulStatusCode = 200>` atau dibungkus helper per status.
3. **Validasi input**  
   `products.ts` memakai `safeParse` manual dari `@lokakas/shared` (contoh: `productsQuery.safeParse(c.req.query())`). Agar `hc` menginferensi tipe query/body, setiap route perlu migrasi ke `@hono/zod-validator` (dependensi baru).
4. **Custom `fetch` di web (`web/src/lib/api/http.ts`)**  
   `http.ts` saat ini sudah menangani:
   - `credentials: "include"` (cookie Better Auth)
   - Serialisasi array `k[]` dan `FormData` (upload gambar produk)
   - Penanganan 401/error terpusat (`onError`) dan pembungkusan `HttpError`
   - Header `Idempotency-Key` dan `AbortSignal`
   Jika diganti `hc`, wrapper custom `fetch` tetap harus mempertahankan seluruh perilaku ini (dan di `web/src/lib/api/client.ts` harus beradaptasi dari `{ data }` ke `Response.json()`).
5. **Dual-branch pada `GET /api/v1/products`**  
   Endpoint mengembalikan `Envelope<Product[]>` (tanpa `page`/`limit`) atau `ProductsPage` (dengan `page`/`limit`). Di `hc`, kedua cabang bercampur menjadi union lebar yang tetap perlu *type guard* atau wrapper di sisi web.

## Perbandingan dengan Alternatif Lebih Murah

| Kriteria | Hono RPC (`hc<AppType>`) | Typed `http.get<T>()` + `@lokakas/shared` |
|---|---|---|
| Dependensi baru | `@hono/zod-validator` (api), `hono` (web) | Tidak ada |
| Tambahan bundle web | ~1,7 KB gzip (margin `initialJsKb` tipis) | 0 B |
| Refactor API | Chain 16 router + refactor `ok`/`fail` + `zValidator` | Tidak ada |
| Risiko `tsc` & IDE | Tinggi (union besar di `AppType`) | Rendah (tipe eksplisit per endpoint) |
| Keamanan kontrak runtime | Validasi input via `zod-validator` (output tidak divalidasi) | Sudah divalidasi `safeParse` + `contract` E2E test |
| Kompatibilitas `lokakas-mobile` | Tidak membantu (Kotlin) | Skema `@lokakas/shared` tetap sumber kebenaran |

## Rekomendasi Tindak Lanjut (No-Go)

1. Pertahankan `web/src/lib/api/http.ts` (~3,4 KB raw, 0 dependensi).
2. Saat menyentuh `web/src/lib/api/client.ts` atau query hook (seperti pada `#225` tahap 2), ganti `any` satu per satu dengan tipe `Envelope<T>` / `z.infer` dari `@lokakas/shared`.
3. Andalkan `test:contract` (Playwright real API, tanpa mock) sebagai penjaga drift antara API dan web.

## Rincian Epic Jika Kelak Memilih Go

Bila tim memutuskan memakai Hono RPC di masa depan (mis. setelah API stabil atau split worker):
1. **Helper respons literal**: ubah `ok`/`created`/`fail` agar mempertahankan literal status (`S extends ContentfulStatusCode`).
2. **Standarisasi validator**: tambah `@hono/zod-validator` dan migrasikan route secara bertahap per domain.
3. **Chaining per domain**: ekspor `type ProductsRoutes = typeof productRoutes` per file, lalu komposisi `export type AppType = typeof api` di `api/src/app.ts`.
4. **Adaptasi web per modul**: bungkus `hc` dengan custom `fetch` (cookie, `Idempotency-Key`, redirect 401) dan migrasi satu resource per PR sambil memantau `tsc --noEmit` serta `scripts/bundle-budget.mjs web`.
