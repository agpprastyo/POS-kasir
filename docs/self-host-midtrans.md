# Panduan Midtrans Production untuk Self-Host

Panduan ini untuk Anda yang menjalankan LokaKas sendiri dan ingin menerima pembayaran Midtrans (Snap, termasuk QRIS) dengan akun Midtrans **production** milik sendiri.

> **Catatan: demo publik LokaKas memakai Midtrans SANDBOX.** Staging dan production milik repo ini hanya showcase portofolio, tidak ada uang sungguhan yang bergerak. Untuk pemakaian nyata, siapkan akun Midtrans production Anda sendiri dan ikuti langkah di bawah.

Midtrans bersifat **opsional**. Tanpa `MIDTRANS_SERVER_KEY`, kasir tetap bisa menerima tunai dan QRIS statis lewat `POST /api/v1/orders/:id/pay/manual`. Endpoint Midtrans mengembalikan `501` selama secret belum diatur.

## 1. Prasyarat

- Akun Midtrans production yang sudah disetujui (verifikasi bisnis selesai) di [dashboard.midtrans.com](https://dashboard.midtrans.com).
- **Server Key** production (*Settings → Access Keys*). Server Key bersifat rahasia.
- Metode pembayaran yang ingin dipakai (mis. QRIS) sudah aktif di akun (*Settings → Snap Preferences / Payment*).
- API LokaKas sudah ter-deploy dan bisa diakses lewat HTTPS publik (lihat bagian *Panduan Deploy* di [README](../README.md)). Midtrans tidak bisa memanggil `localhost`.
- `wrangler` ter-login ke akun Cloudflare Anda (`npx wrangler login`), atau `CLOUDFLARE_API_TOKEN` terpasang.

**Client Key tidak dipakai oleh kode LokaKas.** Pembayaran dibuat di sisi API memakai Snap API dengan Server Key saja; web hanya menerima hasil dari API. Anda tidak perlu menyimpan Client Key di mana pun.

### Sandbox vs production

| | Sandbox | Production |
| --- | --- | --- |
| Dashboard | [dashboard.sandbox.midtrans.com](https://dashboard.sandbox.midtrans.com) | [dashboard.midtrans.com](https://dashboard.midtrans.com) |
| Snap API yang dipanggil API | `https://app.sandbox.midtrans.com/snap/v1/transactions` | `https://app.midtrans.com/snap/v1/transactions` |
| Uang | Simulasi | Sungguhan |
| `MIDTRANS_IS_PRODUCTION` | tidak diatur / bukan `"true"` | `"true"` |

Server Key sandbox dan production berbeda. Key sandbox hanya berlaku di endpoint sandbox, key production hanya di endpoint production. Memasangkan yang salah membuat pembuatan transaksi gagal (`502`, lihat Troubleshooting).

## 2. Variabel Worker

Nama persis dari kode (`api/src/types.ts`, `api/src/routes/orders.ts`):

| Variabel | Fungsi | Nilai |
| --- | --- | --- |
| `MIDTRANS_SERVER_KEY` | Mengaktifkan Midtrans. Dipakai untuk autentikasi ke Snap API dan memverifikasi `signature_key` webhook. | Server Key dari dashboard |
| `MIDTRANS_IS_PRODUCTION` | Memilih endpoint Snap. Production hanya jika nilainya persis string `true`. | `true` untuk production; hapus atau `false` untuk sandbox |

Jangan menulis Server Key di `wrangler.jsonc`, `.env`, atau commit apa pun. Simpan sebagai secret Worker. Perintah di bawah meminta nilai secara interaktif:

```sh
cd api
npx wrangler secret put MIDTRANS_SERVER_KEY --env production
npx wrangler secret put MIDTRANS_IS_PRODUCTION --env production   # ketik: true
```

Ganti `--env production` dengan `--env staging` untuk lingkungan staging. Secret berlaku tanpa deploy ulang kode dan bertahan melewati `wrangler deploy`. Jangan mendefinisikan nama yang sama sekaligus di `vars` pada `wrangler.jsonc` dan sebagai secret.

Untuk pengembangan lokal, taruh di `api/.dev.vars` (sudah di luar repo, jangan di-commit) dan pakai key **sandbox**:

```
MIDTRANS_SERVER_KEY=<server key sandbox>
```

## 3. Notification URL (webhook)

Di dashboard Midtrans: *Settings → Payment → Notification URL* (kolom *Payment Notification URL*). Isi:

```
https://<host-api>/api/v1/orders/midtrans-notification
```

`<host-api>` adalah domain Worker API Anda (route di `api/wrangler.jsonc`, atau `*.workers.dev`). Pasang URL ini di dashboard **sandbox** dan **production** secara terpisah.

Cara kerja endpoint (`api/src/routes/orders.ts`):

- Tidak memakai login. Keaslian diverifikasi dengan `signature_key` = `SHA512(order_id + status_code + gross_amount + MIDTRANS_SERVER_KEY)`.
- `order_id` dari Midtrans dicocokkan ke nomor order LokaKas (`orderNumber`), dan `gross_amount` harus sama dengan total bersih order.
- Order menjadi `paid` jika `transaction_status` adalah `settlement`, atau `capture` dengan `fraud_status` `accept`. Order yang sudah `paid` tidak diubah lagi.

Kode respons:

| Kode | Arti |
| --- | --- |
| `200` | Notifikasi diterima |
| `400` | Payload tidak valid, atau `gross_amount` tidak sama dengan total order |
| `403` | `signature_key` salah |
| `404` | Order dengan `order_id` itu tidak ada |
| `501` | `MIDTRANS_SERVER_KEY` belum diatur |

## 4. Uji: sandbox dulu, baru production

1. Deploy (atau jalankan lokal lewat tunnel HTTPS) dengan `MIDTRANS_SERVER_KEY` **sandbox** dan tanpa `MIDTRANS_IS_PRODUCTION=true`.
2. Pasang Notification URL di dashboard sandbox.
3. Buat order di kasir, pilih pembayaran Midtrans, selesaikan lewat simulator sandbox ([simulator.sandbox.midtrans.com](https://simulator.sandbox.midtrans.com)).
4. Pastikan order berubah menjadi `paid` tanpa aksi manual. Jika tidak, cek *Notification History* di dashboard Midtrans dan `npx wrangler tail --env <env>`.
5. Setelah lolos, ganti ke key production dan `MIDTRANS_IS_PRODUCTION=true` (bagian 2), pasang Notification URL di dashboard production, lalu ikuti checklist di bawah.

## 5. Checklist go-live

- [ ] Akun Midtrans production aktif dan disetujui.
- [ ] QRIS (dan metode lain yang diinginkan) aktif di akun production.
- [ ] `MIDTRANS_SERVER_KEY` berisi Server Key **production**, diatur lewat `wrangler secret put`, tidak ada di repo.
- [ ] `MIDTRANS_IS_PRODUCTION` bernilai `true`.
- [ ] Notification URL production diisi `https://<host-api>/api/v1/orders/midtrans-notification`.
- [ ] `CORS_ORIGIN` di `api/wrangler.jsonc` (env yang dipakai) berisi origin web Anda (lihat Troubleshooting).
- [ ] Transaksi kecil sungguhan (mis. Rp 1.000-10.000) berhasil dan order otomatis `paid`.
- [ ] Dana muncul di dashboard Midtrans, dan refund/void bisa dilakukan bila perlu.

### Rollback ke sandbox

Kembalikan ke sandbox tanpa mengubah kode:

```sh
cd api
npx wrangler secret put MIDTRANS_SERVER_KEY --env production      # key sandbox
npx wrangler secret put MIDTRANS_IS_PRODUCTION --env production   # ketik: false
```

Untuk mematikan Midtrans sepenuhnya (kembali ke tunai dan QRIS statis): `npx wrangler secret delete MIDTRANS_SERVER_KEY --env production`. Order yang sudah dibuat dengan Snap tetap bisa dibayar manual lewat `/pay/manual`.

## 6. Troubleshooting

| Gejala | Penyebab umum | Solusi |
| --- | --- | --- |
| Webhook `403 Invalid Midtrans signature` | Server Key di Worker tidak sama dengan key akun yang mengirim (sandbox vs production tertukar), atau ada spasi/baris baru ikut tersimpan | Pasang ulang secret dengan key yang benar dari akun yang sama dengan Notification URL |
| Webhook `400 Invalid Midtrans notification payload` | Body bukan JSON Midtrans yang lengkap (mis. dikirim manual dengan curl) | Uji lewat transaksi sungguhan/simulator |
| Webhook `400 Gross amount mismatch` | `gross_amount` beda dengan total order (order diubah setelah Snap dibuat) | Buat transaksi Midtrans baru untuk order tersebut |
| Webhook `404 Order not found` | `order_id` tidak ada di DB ini. Notifikasi dari akun/lingkungan lain, atau dari database staging vs production yang tertukar | Pastikan Notification URL menunjuk ke API yang menyimpan order tersebut |
| Webhook `501 Midtrans is not configured` | `MIDTRANS_SERVER_KEY` belum diatur di env yang dipakai | `wrangler secret put ... --env <env>` |
| Pembayaran Midtrans `502 Failed to create Midtrans transaction` | Midtrans menolak: key tidak cocok dengan endpoint (key sandbox dengan `MIDTRANS_IS_PRODUCTION=true` atau sebaliknya), metode belum aktif, atau Midtrans tidak terjangkau (timeout 10 detik) | Samakan key dan `MIDTRANS_IS_PRODUCTION`, cek status akun |
| Pembayaran Midtrans `501` dari kasir | Secret belum diatur | Lihat bagian 2 |
| Kasir gagal memanggil API (error CORS di browser) | `CORS_ORIGIN` tidak memuat origin web. API menolak jika kosong atau wildcard | Isi `CORS_ORIGIN` dengan origin web persis (boleh beberapa, dipisah koma), lalu `wrangler deploy --env <env>` |
| Order tetap belum `paid` padahal bayar | Webhook belum sampai | Cek *Notification History* di dashboard Midtrans dan `wrangler tail` |

CORS hanya memengaruhi panggilan dari browser (kasir ke API). Webhook Midtrans datang dari server ke server sehingga tidak terkena CORS.
