# Panduan Self-Host: Install dan Upgrade

Panduan ini untuk Anda yang menjalankan LokaKas sendiri di akun Cloudflare milik Anda lewat fork GitHub. Instalasi pertama butuh terminal satu kali (membuat akun admin dan mengisi data awal). Setelah itu, upgrade cukup lewat klik di GitHub, tanpa terminal.

Panduan terkait: [Midtrans production](self-host-midtrans.md) (opsional), [Turnstile](security.md) (opsional), [catatan rilis](release-notes.md).

Inventaris resource Cloudflare/GitHub repo asli (bahasa Inggris): [infrastructure.md](infrastructure.md).

### Ringkasan jalur klik

| Jalur | Urutan klik |
| --- | --- |
| Instalasi pertama | Fork → buat API Token → terminal sekali: `npm run setup` (resource, ID, migrasi, secret Worker) → commit `wrangler.jsonc` → pasang GitHub Secrets → *Actions → Deploy to Cloudflare → Run workflow* → terminal sekali (admin + seed) |
| Upgrade | Baca Upgrade notes → *Actions → Backup D1 → Run workflow* (unduh artifact) → **Sync fork → Update branch** → *Actions → Deploy to Cloudflare → Run workflow* → cek login dan satu order uji |
| Backup saja | *Actions → Backup D1 → Run workflow* → unduh artifact dari run tersebut (bagian 4) |

`environment` selalu `production` dan kolom `ref` dikosongkan, kecuali saat rollback (bagian 3). Di dalam job deploy API, migrasi D1 diterapkan lebih dulu, baru Worker API di-deploy.

## 1. Yang dibutuhkan

- Akun GitHub dan akun Cloudflare (Free Tier cukup).
- Node.js 22+ dan Bun 1.2.5+ hanya untuk langkah membuat admin (bagian 2, langkah 7).

## 2. Instalasi pertama

1. **Fork** repository `agpprastyo/POS-kasir` ke akun GitHub Anda.
2. **Buat API Token** (dash.cloudflare.com → *My Profile → API Tokens → Create Token*, template *Edit Cloudflare Workers*, tambah izin D1, KV, R2). Catat juga **Account ID**. D1, KV, dan R2 tidak dibuat lewat dashboard: dibuat oleh skrip di langkah 3.
3. **Bootstrap resource** (terminal, sekali; aman diulang). Skrip membuat D1 `pos-kasir-db-prod`, KV `pos-kasir-kv-prod`, dan R2 `pos-kasir-assets-prod` (dilewati bila sudah ada), menulis ID-nya ke `env.production` di `api/wrangler.jsonc`, menerapkan migrasi D1 remote, lalu menanyakan secret Worker (langkah 6) lewat prompt `wrangler` interaktif. Nilai secret tidak pernah dibaca, dicetak, atau disimpan oleh skrip.

   ```sh
   git clone https://github.com/<akun-anda>/POS-kasir.git && cd POS-kasir
   bun install
   cd api
   npx wrangler login   # atau export CLOUDFLARE_API_TOKEN dan CLOUDFLARE_ACCOUNT_ID
   npm run setup -- --env production --dry-run   # lihat rencana, tanpa memanggil Cloudflare
   npm run setup -- --env production
   ```

   Biarkan awalan default `pos-kasir`: workflow dan konfigurasi memakai nama itu. `--name <awalan>` (huruf kecil, angka, `-`) hanya mengganti nama D1, KV, dan R2; skrip mencetak peringatan, dan Anda harus menyamakan sisanya dengan tangan: `name` Worker (semua env) di `api/`, `web/`, `landing/` `wrangler.jsonc`, service binding di `web/wrangler.jsonc` (`pos-kasir-api`, `pos-kasir-api-staging`), nama D1 (`pos-kasir-db-*`) di `.github/workflows/deploy-cloudflare.yml` dan `.github/workflows/backup-d1.yml`, `dbNames` di `api/scripts/create-admin.mjs`, dan baris seed di `api/README.md`. Secret di langkah ini dipasang ke Worker yang namanya tertulis di `api/wrangler.jsonc`, bukan ke `--name`. Jika `database_id` atau `id` KV yang sudah terisi diganti, skrip mencetak ID lama dan baru; periksa sebelum commit. Commit perubahan `api/wrangler.jsonc` ke `master` fork (ID bukan rahasia). Lalu **ubah sisa konfigurasi di fork Anda** (edit lewat tombol pensil di GitHub, commit ke `master` fork). Hanya nilai milik Anda; nilai di repo asli adalah milik pemilik repo dan tidak jalan di akun Anda:

   | File | Bagian `env.production` | Ganti dengan |
   | --- | --- | --- |
   | `api/wrangler.jsonc` | `vars.CORS_ORIGIN` | Origin web Anda persis tanpa `/` di akhir, mis. `https://lokakas.tokoanda.com` (lebih dari satu origin: pisahkan koma; kosong atau `*` ditolak API dengan `500`) |
   | `api/wrangler.jsonc` | `routes` | Domain custom API Anda, atau hapus blok `routes` untuk memakai alamat `*.workers.dev` |
   | `web/wrangler.jsonc`, `landing/wrangler.jsonc` | `routes` | Domain custom Anda, atau hapus blok `routes` |

   Jangan menyentuh blok `staging` kecuali Anda memakainya.
4. **Tambahkan GitHub Secrets** di fork (*Settings → Secrets and variables → Actions → New repository secret*):

   | Nama | Wajib | Isi |
   | --- | --- | --- |
   | `CLOUDFLARE_API_TOKEN` | ya | API Token dari langkah 2 |
   | `CLOUDFLARE_ACCOUNT_ID` | ya | Account ID Cloudflare |
   | `BACKUP_PASSPHRASE` | untuk backup | Kata sandi panjang buatan Anda. Simpan di password manager, tanpa ini backup tidak bisa dibuka |

   Opsional, tab **Variables**: `TURNSTILE_SITE_KEY` (site key publik Turnstile, dibaca saat build web; kosong = tanpa widget). Urutan pemasangan Turnstile ada di [security.md](security.md).

   Workflow berjalan di GitHub environment `production`; environment dibuat otomatis pada run pertama. Secret di level repository berlaku untuk semuanya.
5. **Jalankan deploy**: *Actions → Deploy to Cloudflare → Run workflow*, `environment` = `production`, kolom `ref` kosongkan. Workflow menjalankan migrasi D1 (`pos-kasir-db-prod`), lalu men-deploy API, web, dan landing. Jika Actions belum aktif di fork, klik tombol aktifkan di tab Actions.

   **Run pertama di akun baru bisa gagal di job `Deploy Web`**: web memakai service binding ke Worker `pos-kasir-api`, dan job web berjalan paralel dengan job API sehingga Worker API belum ada. Tunggu job API selesai hijau, lalu klik **Re-run failed jobs**. Run berikutnya tidak punya masalah ini.
6. **Secret Worker API** (tersimpan di Cloudflare, bukan GitHub). `npm run setup` (langkah 3) sudah menanyakan `BETTER_AUTH_SECRET` dan `BACKUP_PASSPHRASE` (dan Midtrans bila Anda pilih); lewati bila sudah. Untuk secret lain atau lewat dashboard, buka *Workers & Pages → `pos-kasir-api` → Settings → Variables and Secrets*, tambahkan tipe **Secret**:

   | Nama | Wajib | Fungsi |
   | --- | --- | --- |
   | `BETTER_AUTH_SECRET` | ya | Penanda tangan sesi login. Isi string acak panjang (mis. `openssl rand -base64 32`). Tanpa ini API membalas `500 Server misconfigured: BETTER_AUTH_SECRET missing` |
   | `BETTER_AUTH_URL` | tidak | Base URL Better Auth (default `http://localhost:8787`) |
   | `MIDTRANS_SERVER_KEY`, `MIDTRANS_IS_PRODUCTION` | tidak | Lihat [self-host-midtrans.md](self-host-midtrans.md) |
   | `TURNSTILE_SECRET` | tidak | Lihat [security.md](security.md). Pasang setelah web memakai site key |
   | `GOOGLE_CLIENT_ID` | tidak | ID klien OAuth **Web** Google. Mengaktifkan `POST /api/auth/sign-in/social` (login Google via ID token untuk aplikasi native, hanya untuk user yang sudah dibuat admin). Kosong = fitur mati, login email/password tidak berubah. Tidak butuh client secret. Isi sebagai Secret agar tidak terhapus oleh `wrangler deploy`. Langkah Google Cloud lengkap (bahasa Inggris): [google-signin-setup.md](google-signin-setup.md). Aturan keamanan: [security.md](security.md) |
   | `BACKUP_PASSPHRASE` | ya, untuk backup terjadwal | Mengenkripsi setiap backup D1 di R2 (AES-256-GCM). Isi string acak panjang, minimal 16 karakter (mis. `openssl rand -base64 32`). Tanpa ini backup gagal (tidak ada fallback plaintext). Simpan juga di password manager: hilang = backup tidak bisa dibuka. Lihat [backup-restore.md](backup-restore.md) |

   Secret bertahan melewati deploy berikutnya. Jangan menaruh nilai rahasia di `wrangler.jsonc`.
7. **Buat akun admin** (terminal, sekali saja, di folder `api` dari langkah 3):

   ```sh
   npm run create-admin -- --email admin@tokoanda.com --password '<kata-sandi>' --name "Admin" --remote --env production
   ```

   **Wajib: isi data awal** (jalankan sekali, setelah migrasi dari langkah 5, masih di folder `api`). Tabel metode pembayaran hanya terisi lewat file ini; tanpa itu pembayaran order gagal.

   ```sh
   npx wrangler d1 execute pos-kasir-db-prod --env production --remote --file=./scripts/seed.sql
   ```

   Seed menambahkan kategori (Makanan, Minuman, Snack), metode bayar (Tunai, QRIS, Transfer Bank, Debit / EDC), alasan pembatalan, 4 produk contoh, dan branding contoh "Warung Kopi Nusantara". Ubah branding dan hapus produk contoh lewat aplikasi setelah login.
8. Buka alamat web Anda dan login memakai akun admin tadi.

## 3. Upgrade

Ikuti urutan ini. Jangan lewati langkah 1 dan 2.

1. **Baca Upgrade notes** rilis tujuan di halaman *Releases* repo asli: ada migrasi atau tidak, secret/variabel baru, perubahan yang memutus kompatibilitas. Pasang secret/variabel baru lebih dulu bila diminta.
2. **Backup D1**: *Actions → Backup D1 → Run workflow*, `environment` = `production` (detail di bagian 4). Tunggu hijau, lalu **unduh artifact-nya sekarang** (`d1-backup-production-<run id>`); jangan hanya mengandalkan artifact, karena disimpan 7 hari saja.
3. **Ambil kode terbaru ke fork**: di halaman fork klik **Sync fork → Update branch**. Jika GitHub menampilkan branch sudah terkini, langkah ini dilewati. Ini membawa `master` terbaru repo asli, yang bisa lebih baru dari rilis terakhir. Cek Upgrade notes rilis terbaru dan pastikan `master` repo asli sudah sampai ke rilis yang Anda tuju.
4. **Konflik** (hanya jika repo asli mengubah baris yang juga Anda ubah di bagian 2 langkah 3): GitHub menampilkan *Resolve conflicts*. Pertahankan **nilai milik Anda** (`database_id`, KV `id`, `CORS_ORIGIN`, `routes`) dan terima sisanya dari repo asli. Karena Anda hanya mengubah beberapa baris itu, konflik jarang terjadi.
5. **Deploy**: *Actions → Deploy to Cloudflare → Run workflow*, `environment` = `production`, `ref` kosong. Migrasi D1 berjalan lebih dulu, lalu API, web, landing.
6. **Cek**: login, buka halaman kasir, buat satu order uji.

Kolom `ref` (opsional) men-deploy tag atau commit tertentu yang ada di fork Anda, mis. untuk kembali ke kode lama. Kosong = `master` fork. Commit itu harus sudah memuat perubahan `wrangler.jsonc` milik Anda (bagian 2 langkah 3); tag atau SHA asli repo asli membawa ID milik pemilik repo dan tidak jalan di akun Anda. Tag repo asli tidak ikut ter-sync ke fork, jadi gunakan SHA commit di fork.

Catatan: push/merge ke `master` fork memicu run otomatis ke `staging` yang gagal (database staging repo asli tidak ada di akun Anda). Ini normal dan tidak memengaruhi production; abaikan run merah itu dan jalankan deploy `production` secara manual.

### Rollback

Migrasi D1 hanya maju. Mengembalikan kode lama tidak membatalkan migrasi. Jika upgrade gagal:

1. Deploy ulang kode lama dengan `ref` (catatan: kode lama bisa tidak cocok dengan skema baru; baca Upgrade notes rilis tersebut).
2. Untuk mengembalikan data, pakai **D1 Time Travel** (hanya lewat `wrangler`, tidak ada menu dashboard; retensi 7 hari di paket Free, 30 hari di Paid). Ini juga memundurkan status migrasi, sehingga lebih tepat setelah migrasi yang gagal. Di folder `api`:

   ```sh
   npx wrangler d1 time-travel info pos-kasir-db-prod --env production
   npx wrangler d1 time-travel restore pos-kasir-db-prod --env production --timestamp=<unix-timestamp-sebelum-upgrade>
   ```

   **Peringatan: restore menimpa database yang berjalan dan data setelah timestamp itu hilang.** Wrangler mencetak bookmark untuk membatalkan restore; simpan.
   Alternatif: backup dari bagian 4.

## 4. Backup D1

Ada dua jalur backup. **Terjadwal (otomatis):** cron Worker harian menulis dump terenkripsi ke R2 (`backups/daily|weekly|monthly/`), lihat [backup-restore.md](backup-restore.md); butuh secret Worker `BACKUP_PASSPHRASE`. **Manual:** workflow `.github/workflows/backup-d1.yml` hanya berjalan manual (tanpa jadwal) dan menghasilkan artifact terpisah dengan secret GitHub `BACKUP_PASSPHRASE` (format `openssl`, bukan format Worker). Selama export berjalan, D1 menahan request lain sebentar, jalankan di luar jam ramai. `BACKUP_PASSPHRASE` harus panjang dan acak.

1. *Actions → Backup D1 → Run workflow*, pilih `environment`.
2. Setelah hijau, buka run tersebut, bagian **Artifacts**, unduh `d1-backup-<env>-<run id>`. Artifact disimpan 7 hari.
3. Isi backup berisi data pengguna dan hash kata sandi, karena itu file dienkripsi dengan `BACKUP_PASSPHRASE` (workflow gagal jika secret belum ada). Fork publik punya artifact yang bisa diunduh siapa pun yang login ke GitHub, jangan kirim file tanpa enkripsi.
4. Buka file hasil unduhan (zip berisi `backup.sql.enc`):

   ```sh
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in backup.sql.enc -out backup.sql
   ```

Restore dari file ini: impor ke database D1 **kosong** (`npx wrangler d1 execute <nama-db-baru> --remote --file=backup.sql`), lalu arahkan `database_id` di `api/wrangler.jsonc` ke database itu dan deploy. Mengimpor ke database yang sudah berisi tabel akan bentrok. Backup hanya mencakup D1: gambar di R2 (`pos-kasir-assets-prod`) tidak ikut.

## 5. Daftar nama (diverifikasi dari kode)

| Lokasi | Nama |
| --- | --- |
| GitHub Secrets | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (`deploy-cloudflare.yml`, `backup-d1.yml`), `BACKUP_PASSPHRASE` (`backup-d1.yml`) |
| GitHub Variables | `TURNSTILE_SITE_KEY` (`deploy-cloudflare.yml`) |
| Secret Worker API | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_IS_PRODUCTION`, `TURNSTILE_SECRET`, `GOOGLE_CLIENT_ID` (opsional), `BACKUP_PASSPHRASE` (`api/src/types.ts`) |
| Nama resource production | D1 `pos-kasir-db-prod`, R2 `pos-kasir-assets-prod`, Worker `pos-kasir-api`, `pos-kasir-web`, `pos-kasir-landing` |

Staging memakai `pos-kasir-db-staging` dan `pos-kasir-assets-staging` dengan alur yang sama (`environment` = `staging`).

## 6. Jika gagal

| Gejala | Penyebab dan perbaikan |
| --- | --- |
| API membalas `500 Server misconfigured: BETTER_AUTH_SECRET missing` | Secret Worker API belum dipasang. Pasang sesuai bagian 2 langkah 6, lalu muat ulang halaman (tidak perlu deploy ulang; secret bertahan melewati deploy) |
| API membalas `500 Server misconfigured: CORS_ORIGIN must be an explicit origin` | `vars.CORS_ORIGIN` di `env.production` kosong atau `*`, atau masih milik repo asli. Isi origin web Anda persis (bagian 2 langkah 3), commit, lalu deploy `production` lagi |
| Job `Deploy Web` merah pada run pertama di akun baru | Worker API belum ada saat job web berjalan. Tunggu job API hijau, klik **Re-run failed jobs** (bagian 2 langkah 5) |
| Muncul *Resolve conflicts* saat Sync fork | Repo asli mengubah baris yang juga Anda ubah. Pertahankan nilai milik Anda (`database_id`, KV `id`, `CORS_ORIGIN`, `routes`), terima sisanya (bagian 3 langkah 4) |
| Run `staging` merah setelah push atau Sync fork ke `master` fork | Normal: database staging repo asli tidak ada di akun Anda. Abaikan run itu; deploy `production` secara manual (bagian 3) |
| Workflow `Backup D1` gagal soal `BACKUP_PASSPHRASE` | Secret GitHub belum dipasang. Tambahkan sesuai bagian 2 langkah 4, lalu jalankan ulang (bagian 4) |
