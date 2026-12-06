# PNTC (Positive & Negative Test Cases) — Staging

Dokumen ini berisi daftar kasus uji positif dan negatif (PNTC) untuk verifikasi fungsionalitas inti aplikasi **POS-kasir** pada lingkungan *staging*, beserta hasil eksekusi *Playwright E2E tests* dan pengecekan konektivitas *staging URLs*.

---

## 1. Staging Connectivity & Cloudflare Access Check

Pengecekan dilakukan menggunakan `curl -sSI --max-time 10` (headless, tanpa sesi/token Cloudflare Access):

| Endpoint | Status HTTP | Observasi |
| --- | --- | --- |
| `https://staging-kasir.agprastyo.com` | `302 Found` | Redirect ke `https://agprastyo.cloudflareaccess.com/cdn-cgi/access/login/staging-kasir.agprastyo.com?...` (`www-authenticate: Cloudflare-Access`). |
| `https://staging-app-kasir.agprastyo.com` | `302 Found` | Redirect ke `https://agprastyo.cloudflareaccess.com/cdn-cgi/access/login/staging-app-kasir.agprastyo.com?...` (`www-authenticate: Cloudflare-Access`). |
| `https://staging-api-kasir.agprastyo.com/healthz` | `302 Found` | Redirect ke `https://agprastyo.cloudflareaccess.com/cdn-cgi/access/login/staging-api-kasir.agprastyo.com?...` (`www-authenticate: Cloudflare-Access`). |

**Catatan:** Seluruh URL staging dilindungi oleh **Cloudflare Access**. Pengujian *headless* atau otomasi CI/CD terhadap staging memerlukan header `CF-Access-Client-Id` dan `CF-Access-Client-Secret` (Service Token) atau cookie `CF_Authorization` yang valid.

---

## 2. Hasil Playwright E2E Tests (`web/tests/e2e`)

Eksekusi `cd web && bun run build && bun run test:e2e` (menggunakan `vite preview --port 4173` dan `mockApi`):

- **Total:** 13 passed (5.6s)
- `auth.spec.ts` (6 tests):
  - Redirect user yang belum terautentikasi ke `/id/login`
  - Tombol `Masuk` tetap *disabled* untuk format email tidak valid
  - Menampilkan pesan error server (`Invalid email or password`) untuk kredensial salah
  - Login sebagai `admin` berhasil dan menampilkan menu `Laporan` (RBAC)
  - Login sebagai `cashier` berhasil, menampilkan menu `Kasir`, dan menyembunyikan menu `Laporan` (RBAC)
  - Logout mengembalikan user ke `/id/login`
- `checkout.spec.ts` (6 tests):
  - Menambah produk ke keranjang, menghitung subtotal & kuantitas, serta menghapus item
  - Produk habis stok (`Roti Bakar`) ditandai non-aktif (`cursor-not-allowed`) dan tidak dapat ditambahkan ke keranjang
  - Pembayaran tunai (Cash) dengan `x-idempotency-key` dan nominal cukup berhasil, mengosongkan keranjang, dan menampilkan kembalian
  - Pembayaran tunai dengan nominal kurang ditolak
  - Pembayaran QRIS dinamis (Midtrans) menghasilkan QR code
  - Pembayaran QRIS statis melalui konfirmasi manual berhasil
- `smoke.spec.ts` (1 test):
  - Aplikasi termuat dan merender halaman login atau root

---

## 3. Positive & Negative Test Cases (PNTC)

### A. Auth (Better Auth: Login, Logout, Session, & Role/RBAC)

| ID | Tipe | Skenario | Langkah / Input | Ekspektasi |
| --- | --- | --- | --- | --- |
| AUTH-P01 | Positive | Login berhasil sebagai `admin` | Masukkan email & password `admin` valid di `/id/login`, klik `Masuk` | Redirect ke `/id`, sesi aktif, menu `Laporan` & manajemen tampil |
| AUTH-P02 | Positive | Login berhasil sebagai `cashier` | Masukkan email & password `cashier` valid di `/id/login`, klik `Masuk` | Redirect ke `/id`, menu `Kasir` tampil, menu `Laporan` tidak tampil |
| AUTH-P03 | Positive | Logout mengakhiri sesi | Klik tombol `Logout`/`Keluar` saat sudah login | Sesi dihapus, redirect ke `/id/login`, akses ke `/id/order` kembali diredirect ke login |
| AUTH-N01 | Negative | Akses halaman terproteksi tanpa login | Buka `/id/order` tanpa sesi aktif | Redirect otomatis ke `/id/login` |
| AUTH-N02 | Negative | Format email tidak valid | Isi `#email` dengan `"not-an-email"` | Tombol `Masuk` tetap *disabled*, form tidak terkirim |
| AUTH-N03 | Negative | Kredensial salah | Isi email valid dengan password salah, klik `Masuk` | Muncul pesan error `Invalid email or password`, tetap di `/id/login` |
| AUTH-N04 | Negative | Akses endpoint admin oleh `cashier` | `cashier` memanggil endpoint khusus `admin`/`manager` | Ditolak dengan status `403 Forbidden` |

### B. Products (Katalog & Manajemen Produk)

| ID | Tipe | Skenario | Langkah / Input | Ekspektasi |
| --- | --- | --- | --- | --- |
| PROD-P01 | Positive | Menampilkan daftar produk aktif | Buka `/id/order` sebagai `cashier`/`admin` | Daftar produk tampil beserta harga dan status stok |
| PROD-P02 | Positive | Menambah produk ke keranjang | Klik kartu produk dengan stok tersedia (mis. `Kopi Susu`) | Produk masuk keranjang, jumlah item & subtotal bertambah |
| PROD-N01 | Negative | Produk habis stok tidak dapat dipilih | Klik kartu produk dengan stok `0` (mis. `Roti Bakar`) | Kartu memiliki state non-aktif (`cursor-not-allowed`), keranjang tetap kosong |
| PROD-N02 | Negative | Membuat/mengubah produk tanpa hak akses | `cashier` mencoba `POST`/`PUT`/`DELETE` produk | Ditolak dengan `403 Forbidden` |

### C. Orders / Checkout (Tunai & QRIS)

| ID | Tipe | Skenario | Langkah / Input | Ekspektasi |
| --- | --- | --- | --- | --- |
| ORD-P01 | Positive | Checkout & bayar tunai (Cash) | Tambah produk, klik `Bayar`, pilih tab `Cash`, isi nominal >= total, klik `Bayar Pesanan` | Request `POST /orders` menyertakan `x-idempotency-key`, `payManual` sukses, keranjang kosong, kembalian tampil |
| ORD-P02 | Positive | Checkout & bayar QRIS Dinamis (Midtrans) | Tambah produk, klik `Bayar`, pilih tab `QRIS`, generate QR | QR code pembayaran dinamis tampil dan menunggu status pembayaran |
| ORD-P03 | Positive | Checkout & bayar QRIS Statis | Tambah produk, klik `Bayar`, pilih tab QRIS statis, konfirmasi manual | Order berstatus lunas dan keranjang dikosongkan |
| ORD-N01 | Negative | Bayar tunai dengan nominal kurang | Pilih tab `Cash`, isi nominal `< total`, klik `Bayar Pesanan` | Pembayaran ditolak, validasi error tampil, order tidak lunas |
| ORD-N02 | Negative | Checkout dengan keranjang kosong | Buka `/id/order` tanpa item di keranjang | Tombol `Bayar` tidak aktif / tidak dapat membuat order kosong |
| ORD-N03 | Negative | Duplikasi request dengan idempotency key sama | Kirim ulang `POST /orders` dengan `x-idempotency-key` yang sama | Server mencegah pembuatan order ganda |

### D. `print-data` (`GET /api/v1/orders/:id/print-data`)

| ID | Tipe | Skenario | Langkah / Input | Ekspektasi |
| --- | --- | --- | --- | --- |
| PRN-P01 | Positive | Ambil data cetak struk order valid | `GET /api/v1/orders/:id/print-data` dengan role `admin`/`manager`/`cashier` untuk order yang ada | Status `200 OK`, mengembalikan payload perintah ESC/POS base64 siap cetak |
| PRN-N01 | Negative | Akses `print-data` tanpa autentikasi | `GET /api/v1/orders/:id/print-data` tanpa cookie/token sesi | Status `401 Unauthorized` |
| PRN-N02 | Negative | Order ID tidak ditemukan / format tidak valid | `GET /api/v1/orders/invalid-id/print-data` atau UUID tidak ada | Status `400 Bad Request` atau `404 Not Found` |
