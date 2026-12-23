# Backup & Restore D1

Backup terjadwal D1 ke R2 dikerjakan cron harian Worker (`api/src/cron.ts`, jam 19:00 UTC = 02:00 WIB, di `api/wrangler.jsonc` untuk staging dan production):

| Jenis | Kapan (UTC) | Object R2 | Retensi default |
|---|---|---|---|
| `daily` | setiap hari | `backups/daily/<YYYY-MM-DD>.sql.gz.enc` | 7 |
| `weekly` | hari Minggu | `backups/weekly/<YYYY-MM-DD>.sql.gz.enc` | 4 |
| `monthly` | tanggal 1 | `backups/monthly/<YYYY-MM-DD>.sql.gz.enc` | 12 |

Isi file: dump SQL seluruh tabel D1 (skema + `INSERT` per baris, satu statement per baris), digzip, lalu
**dienkripsi** dengan secret Worker `BACKUP_PASSPHRASE` sebelum ditulis ke R2 (ekstensi `.sql.gz.enc`).
Retensi bisa diubah di Settings → tab Backup (admin); nilai `0` = tidak pernah dihapus.
Di luar jadwal, admin bisa membuat backup harian sekarang (tombol **Backup sekarang**,
menimpa file `daily` hari itu) dan mengunduh daftar backup dari halaman yang sama.
`POST /backups/run` hanya menerima `daily` (atau tanpa `kind`); `weekly`/`monthly` dibalas `400`
karena hanya dibuat cron (Minggu / tanggal 1) dan run manual akan menimpa file periode itu dengan
snapshot hari lain. Unduhan mengembalikan file terenkripsi apa adanya dan mencatat activity log
`DOWNLOAD` / `BACKUP` (`entityId` = kunci R2, `details` = `key` dan `actor` = ID pengguna; tanpa
passphrase atau isi file).

Endpoint `/backups/*` dan `/settings/backup` butuh permission `settings.manage` (role bawaan
`admin` dan super admin); role lain mendapat `403`. Objek `backups/*` di bucket R2 yang sama
dengan aset tidak pernah dilayani lewat `/api/v1/assets/*` maupun `/assets/*` (selalu `404`). Hal yang sama berlaku untuk kunci di dalam namespace workspace (`workspaces/<id>/backups/...`).

> **Wajib set `BACKUP_PASSPHRASE`** (Worker secret, minimal 16 karakter, panjang dan acak:
> `openssl rand -base64 32`; `npx wrangler secret put BACKUP_PASSPHRASE`). Tanpa secret ini
> backup **gagal** (tidak ada fallback plaintext), dicatat di activity log, dan run cron
> dilaporkan gagal. Simpan passphrase di password manager terpisah dari Cloudflare: kehilangan
> passphrase = backup tidak bisa dibuka. Mengganti passphrase tidak mengubah file lama; catat
> passphrase mana yang dipakai pada tanggal berapa.

Yang **tidak** ikut dalam backup ini:

- Objek R2 lain (logo, gambar produk): simpan terpisah.
- Baris tabel `session` dan `verification` (token login aktif dan token verifikasi). Skemanya tetap
  ada; setelah restore semua pengguna harus login ulang. Kolom `account.password`/`access_token`/
  `refresh_token`/`id_token` tetap ikut (hash kata sandi), itulah alasan file dienkripsi.
- Nilai tabel `settings` disalin apa adanya: rahasia yang tersimpan terenkripsi (issue #130) tetap
  ciphertext, yang belum terenkripsi ikut sebagai plaintext di dalam file yang sudah terenkripsi.

### Format file (v1)

Semua bilangan big-endian. Header tidak rahasia, sisanya ciphertext:

| Offset | Ukuran | Isi |
|---|---|---|
| 0 | 4 | magic `LKB1` |
| 4 | 4 | iterasi PBKDF2 per putaran (100000) |
| 8 | 1 | jumlah putaran (6) |
| 9 | 16 | salt acak per file |
| 25 | 12 | IV AES-GCM acak per file |
| 37 | sisa | ciphertext AES-256-GCM (+ tag 16 byte) dari file `.sql.gz` |

Kunci = PBKDF2-HMAC-SHA256 yang dirantai `putaran` kali (password putaran 1 = passphrase, putaran
n+1 = keluaran putaran n, salt sama), 6 x 100000 = 600000 iterasi total (setara OWASP). Dirantai
karena runtime Workers menolak lebih dari 100000 iterasi per panggilan PBKDF2. 37 byte header
menjadi additional data GCM, jadi mengubah header membuat dekripsi gagal.

## Dekripsi

Butuh Node >= 22.18 dan checkout repo ini (skrip memakai modul `api/src/lib/backupCrypto.ts` yang sama
dengan Worker):

```sh
export BACKUP_PASSPHRASE='<passphrase>'
node scripts/decrypt-backup.mjs daily-<YYYY-MM-DD>.sql.gz.enc <YYYY-MM-DD>.sql
```

Hasilnya `<YYYY-MM-DD>.sql` (sudah digunzip). Passphrase salah atau file rusak: skrip berhenti
dengan `Decryption failed: wrong passphrase or corrupted file` dan tidak menulis apa pun.

## Restore manual

Tidak ada tombol restore otomatis. Restore selalu manual ke database **baru dan kosong**:

1. Unduh file backup dari Settings → Backup (**Unduh**), atau dari bucket R2
   (`pos-kasir-assets-prod` / staging) dengan `wrangler r2 object get`.
2. Dekripsi (bagian di atas) menjadi `<YYYY-MM-DD>.sql`.
3. Baris pertama dump adalah komentar blok berisi `schema-version: <nama migrasi terakhir>`
   (mis. `0007_rbac.sql`). Dump berisi tabel `d1_migrations` beserta barisnya, jadi riwayat migrasi
   ikut pulih dan `wrangler d1 migrations apply` berikutnya hanya menjalankan migrasi yang lebih baru.
   Pastikan kode yang di-deploy setelah restore minimal sebanyak versi itu.
4. Buat D1 baru yang kosong, lalu impor dump ke sana:

   ```sh
   cd api
   npx wrangler d1 create <nama-db-baru>
   npx wrangler d1 execute <nama-db-baru> --remote --file=../<YYYY-MM-DD>.sql
   ```

   File tidak berisi `BEGIN`/`COMMIT` (D1 melarang transaksi di dalam transaksi impor); urutan
   `INSERT` mengikuti dependensi foreign key dan `PRAGMA defer_foreign_keys=true` menunda cek FK
   sampai akhir impor. Jangan impor ke database yang sudah berisi tabel (bentrok skema). Untuk
   mencoba lokal dulu, ganti `--remote` dengan `--local` (database lokal kosong).
5. Arahkan `database_id` di `api/wrangler.jsonc` (env terkait) ke database baru,
   lalu deploy Worker. Pastikan secret Worker (`BETTER_AUTH_SECRET` dan
   turunannya) sama dengan saat backup dibuat; bila rotasi secret sudah terjadi,
   rahasia di `settings` tidak bisa dibuka dan harus diisi ulang dari Settings.
   Semua pengguna harus login ulang (tabel `session` kosong).
6. Verifikasi: login, cek jumlah data (produk, pesanan, pengguna) di UI atau
   `SELECT COUNT(*) FROM products` dst. bandingkan dengan kondisi sebelum restore.
   `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1` harus sama dengan `schema-version`.

Rollback: kembalikan `database_id` ke D1 lama dan deploy ulang. Database lama
tidak diubah oleh proses restore ini.

Tes otomatis `BKP-P04` (`api/test/backup.test.ts`) menjalankan seluruh isi dump apa adanya ke D1
kosong dan membandingkan jumlah baris per tabel.

> Belum diverifikasi di D1 `--remote` (staging): impor `--remote` lewat jalur `/import` Cloudflare
> hanya diuji lewat `--local` dan `D1Database.exec` di Vitest. Catat hasil uji staging di sini
> setelah dijalankan.

## Batas ukuran dan waktu

Dump dibangun di Worker dan seluruh hasil gzip dimuat di memori sebelum dienkripsi.

- Batas Workers (dokumentasi resmi Cloudflare,
  [Workers limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)):
  **Free**: CPU 10 ms per request dan per Cron Trigger. **Paid**: CPU per request HTTP default
  30 detik, bisa dinaikkan sampai 5 menit; CPU per Cron Trigger dengan interval >= 1 jam (cron ini
  harian) 15 menit, dan durasi (wall time) cron juga 15 menit. Repo ini tidak mengatur `limits.cpu_ms`
  ([konfigurasi](https://developers.cloudflare.com/workers/wrangler/configuration/#limits)), jadi
  default platform berlaku; tombol **Backup sekarang** (request HTTP) tetap kena batas 30 detik.
  Memori 128 MB per isolate di kedua paket. Waktu menunggu D1/R2 tidak dihitung sebagai CPU.
  Gzip, enkripsi PBKDF2 600000 iterasi, dan pembuatan SQL memakai CPU. Penilaian kami (bukan angka
  Cloudflare): 10 ms tidak cukup untuk itu, jadi backup ini mengasumsikan Workers Paid.
- Titik di mana dump berhenti muat belum diukur di D1 sungguhan: tidak ada angka ukuran DB yang
  dijamin. Ukur dengan `wrangler tail` / Workers Logs (CPU time per invokasi cron) dan naikkan
  `limits.cpu_ms` atau pindah ke Workflow/Queue/D1 export bila mendekati batas.
- Batas keras (size guard): dump SQL tidak terkompresi maksimal 100 MiB (`MAX_DUMP_BYTES`). Dump
  dihentikan di tengah jalan sebelum diunggah ke R2 dan dicatat di activity log (`CREATE`/`BACKUP`,
  `details.status = "failed"`, `details.reason = "too_large"`, pesan menyebut batas), sehingga
  kegagalan terlihat jelas dan tidak ada file setengah jadi.
- Batas praktis: evaluasi ulang (enkripsi per-chunk, atau Workflow/Queue/D1 export) bila file
  `.sql.gz.enc` melewati ~50 MB atau run cron mendekati batas CPU Worker.
  Paging memakai keyset (`rowid > ?`), jadi biaya linear terhadap jumlah baris, bukan kuadrat.
- Dump bukan snapshot lintas tabel: D1 tidak punya transaksi multi-query, sehingga baris bisa
  berubah antar tabel saat POS aktif (cron 19:00 UTC = 02:00 WIB, di luar jam buka toko pada umumnya). Untuk titik waktu yang konsisten
  (mis. sebelum upgrade) pakai D1 Time Travel, lihat `docs/self-host.md`.
- Tombol **Backup sekarang** (`POST /backups/run`) berjalan di dalam request; dua klik bersamaan
  menjalankan dua dump dan menulis dua baris activity log (file hari itu tertimpa, hasilnya sama).

> Semua tanggal backup (nama file, jenis `weekly`/`monthly`) memakai UTC: cron 02:00 WIB menulis
> `daily/<tanggal UTC>`, yaitu sehari sebelum tanggal WIB saat run (02:00 WIB 21 Mei = 19:00 UTC 20 Mei = file `2026-05-20`).

## Ekspor dan restore per workspace

Selain backup seinstance di atas (hanya workspace `default`), admin tiap workspace dengan izin `settings.manage`
bisa mengekspor dan memulihkan **data workspace aktif saja** (JSON):

- `GET /api/v1/workspace-backup/export`: unduh file JSON (`pos-kasir.workspace-export`, versi 1): kategori, metode bayar,
  alasan batal, promosi, pelanggan, produk (+ opsi, riwayat stok), shift, kas, pesanan (+ item, opsi), dan setting
  `branding`/`printer`. Tidak ikut: akun/anggota/role, activity log, kunci idempotensi, retensi backup, dan setting rahasia
  (mis. gateway pembayaran). Gambar tidak ikut (hanya URL-nya); workspace yang melebihi 10.000 baris dibalas `413`.
- `POST /api/v1/workspace-backup/restore` dengan header `Idempotency-Key`: body = file ekspor (maks 4 MiB, 10.000 baris,
  divalidasi ketat). Mode **ganti**: data bisnis workspace aktif dihapus lalu diisi dari file dalam satu batch atomik
  (gagal = tidak ada yang berubah). Kategori, metode bayar, dan alasan batal digabung berdasarkan nama. Pengguna yang
  bukan anggota workspace menjadi kosong (shift dan kas memakai pemulih). Id baris yang sudah dipakai workspace lain
  membuat restore ditolak `409`; workspace lain tidak pernah disentuh.

Ekspor yang hasilnya melebihi 4 MiB ditolak `413` (`EXPORT_TOO_LARGE`) agar berkas yang diunduh selalu bisa
dipulihkan. Restore yang memuat lebih dari satu shift `open` milik pengguna non-anggota (semuanya dipetakan ke
pemulih) ditolak `400` (`SHIFT_OPEN_CONFLICT`): tutup shift lalu ekspor ulang.

> **Izin dan penanganan berkas.** `settings.manage` di endpoint ini berarti baca penuh seluruh data bisnis
> workspace (pelanggan: telepon, email, alamat; harga modal; pesanan; shift dan kas) dan hak menghapus lalu menulis
> ulang riwayat itu (restore mode ganti tidak membuat ekspor otomatis sebelum menghapus: unduh ekspor dulu). Anggap
> setara admin penuh; jangan berikan ke peran kustom yang tidak boleh membaca data tersebut. Berkas ekspor **tidak
> terenkripsi** dan memuat data pribadi: simpan di tempat terkendali, jangan kirim lewat kanal terbuka, hapus
> salinan yang tidak dipakai. Jangan menyimpan kredensial di setting `branding`/`printer` (ikut terekspor).

Ekspor ini bukan pengganti backup seinstance atau D1 Time Travel untuk pemulihan bencana.

## Kegagalan backup

Tiap jenis (daily/weekly/monthly) dijalankan sendiri-sendiri: satu gagal tidak menghentikan yang
lain, dan backup berjalan lebih dulu sehingga langkah cron lain (tutup shift, bersih idempotency)
yang gagal tidak melewatkannya. Kegagalan backup:

- dicatat di activity log (`CREATE`, entity `BACKUP`, `userId` kosong, `details.status = "failed"`,
  pesan galat tanpa secret) dan sebagai log terstruktur `cron_backup_failed`;
- membuat run cron dilaporkan **gagal** di Cloudflare (handler melempar galat setelah semua langkah
  selesai).

Backup manual yang gagal mencatat baris activity log yang sama dan membalas `500`. Belum ada
notifikasi otomatis (menunggu issue #133); pantau activity log (filter entity `BACKUP`) dan status cron.

Workflow GitHub `.github/workflows/backup-d1.yml` tetap ada sebagai jalur backup
manual terenkripsi terpisah (artifact), lihat `docs/self-host.md` bagian 4.
