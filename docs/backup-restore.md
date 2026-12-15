# Backup & Restore D1

Backup terjadwal D1 ke R2 dikerjakan cron harian Worker (`api/src/cron.ts`, jam 03:00 UTC):

| Jenis | Kapan (UTC) | Object R2 | Retensi default |
|---|---|---|---|
| `daily` | setiap hari | `backups/daily/<YYYY-MM-DD>.sql.gz` | 7 |
| `weekly` | hari Minggu | `backups/weekly/<YYYY-MM-DD>.sql.gz` | 4 |
| `monthly` | tanggal 1 | `backups/monthly/<YYYY-MM-DD>.sql.gz` | 12 |

Isi file: dump SQL seluruh tabel D1 (skema + `INSERT` per baris, batched), digzip.
Retensi bisa diubah di Settings → tab Backup (admin); nilai `0` = tidak pernah dihapus.
Di luar jadwal, admin bisa membuat backup harian sekarang (tombol **Backup sekarang**,
menimpa file `daily` hari itu) dan mengunduh daftar backup dari halaman yang sama.

> File backup berisi seluruh data pengguna termasuk hash kata sandi. Bucket R2
> bersifat privat dan unduhan hanya untuk admin, tetapi perlakukan file `.sql.gz`
> sebagai rahasia: jangan commit, jangan kirim lewat kanal tidak aman.
> Dump menyalin nilai tabel `settings` apa adanya dari D1. Bila rahasia di sana
> tersimpan terenkripsi (issue #130), ia tetap ciphertext di dump; bila belum,
> ia ikut sebagai plaintext — keduanya alasan file ini rahasia.

Yang **tidak** ikut dalam backup ini: objek R2 lain (logo, gambar produk). Backup
tersebut harus disimpan terpisah.

## Restore manual

Tidak ada tombol restore otomatis. Restore selalu manual ke database **baru dan kosong**:

1. Unduh file backup dari Settings → Backup (**Unduh**), atau dari bucket R2
   (`pos-kasir-assets-prod` / staging) dengan `wrangler r2 object get`.
2. Buka gzip-nya:

   ```sh
   gunzip <YYYY-MM-DD>.sql.gz   # menghasilkan <YYYY-MM-DD>.sql
   ```

3. Buat D1 baru yang kosong, lalu impor dump ke sana:

   ```sh
   cd api
   npx wrangler d1 create <nama-db-baru>
   npx wrangler d1 execute <nama-db-baru> --remote --file=<YYYY-MM-DD>.sql
   ```

   Jangan impor ke database yang sudah berisi tabel: bentrok skema. Untuk
   mencoba lokal dulu, ganti `--remote` dengan `--local` (database lokal kosong).

4. Arahkan `database_id` di `api/wrangler.jsonc` (env terkait) ke database baru,
   lalu deploy Worker. Pastikan secret Worker (`BETTER_AUTH_SECRET` dan
   turunannya) sama dengan saat backup dibuat; bila rotasi secret sudah terjadi,
   rahasia di `settings` tidak bisa dibuka dan harus diisi ulang dari Settings.
5. Verifikasi: login, cek jumlah data (produk, pesanan, pengguna) di UI atau
   `SELECT COUNT(*) FROM products` dst. bandingkan dengan kondisi sebelum restore.

Rollback: kembalikan `database_id` ke D1 lama dan deploy ulang. Database lama
tidak diubah oleh proses restore ini.

## Kegagalan backup

Bila run cron gagal, Worker mencatat log error terstruktur `cron_backup_failed`
(di log Worker / observability). Belum ada notifikasi otomatis (menunggu issue
notifikasi #133); pantau log tersebut sampai notifikasi tersedia.

Workflow GitHub `.github/workflows/backup-d1.yml` tetap ada sebagai jalur backup
manual terenkripsi terpisah (artifact), lihat `docs/self-host.md` bagian 4.
