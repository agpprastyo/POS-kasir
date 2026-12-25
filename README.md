# LokaKas (Point of Sales System)

[![CI - API](https://github.com/agpprastyo/POS-kasir/actions/workflows/ci-api.yml/badge.svg)](https://github.com/agpprastyo/POS-kasir/actions/workflows/ci-api.yml)
[![CI - Web](https://github.com/agpprastyo/POS-kasir/actions/workflows/ci-web.yml/badge.svg)](https://github.com/agpprastyo/POS-kasir/actions/workflows/ci-web.yml)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Hono](https://img.shields.io/badge/Hono-4-E36002?logo=hono&logoColor=white)](https://hono.dev/)
[![Cloudflare D1](https://img.shields.io/badge/Cloudflare-D1-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/d1/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Better Auth](https://img.shields.io/badge/Better%20Auth-1.x-000000)](https://www.better-auth.com/)
[![Midtrans](https://img.shields.io/badge/Midtrans-QRIS-002855)](https://midtrans.com/)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

**LokaKas** adalah aplikasi Point of Sales (POS) modern berbasis serverless yang dirancang untuk **UMKM** dan bisnis ritel. Dibangun di atas **Cloudflare Edge Network** dengan biaya operasional minimal (gratis di Cloudflare Free Tier) tanpa perlu mengelola server.

> Nama produk sekarang LokaKas, dengan domain `lokakas.id`. Nama repo (`POS-kasir`), nama Worker (`pos-kasir-*`), nama database, dan nama internal package tidak berubah.

> Transisi: produksi masih berjalan di host lama `*.agprastyo.com` sampai tag rilis berikutnya; host lama dihentikan setelah itu, tanpa redirect.

---

## Live Demo

| Layanan | URL |
|---------|-----|
| **Landing Page** | https://lokakas.id |
| **Web App (POS)** | https://app.lokakas.id |
| **API Endpoint** | https://api.lokakas.id |

### Akun Demo

| Role | Email | Password |
|------|-------|----------|
| **Admin** | `admin@example.com` | `passwordrahasia` |
| **Manager** | `manager@example.com` | `passwordrahasia` |
| **Cashier** | `cashier@example.com` | `passwordrahasia` |

---

## Fitur Utama

- **Auth & RBAC**: Autentikasi berbasis Better Auth dengan peran Admin, Manager, dan Cashier.
- **Manajemen Produk & Stok**: Produk, kategori, varian, riwayat stok, upload gambar ke Cloudflare R2, serta soft-delete & restore.
- **Kasir & Order**: Sistem keranjang, alur pesanan, status operasional, dan diskon/promosi.
- **Pembayaran**: Tunai/manual serta integrasi **Midtrans** (QRIS).
- **Manajemen Shift**: Buka/tutup shift kasir, transaksi kas, dan rekonsiliasi.
- **Laporan & Analitik**: Tren penjualan, performa produk, peringkat kasir, ringkasan profit, dan stok menipis.
- **Cetak Struk Thermal**: Dukungan ESC/POS (printer jaringan & Web Bluetooth).
- **Sinkronisasi Real-time**: Cloudflare Durable Objects (`OrderSyncDO`) untuk sinkronisasi antar kasir.
- **Multi-bahasa & Tema**: Dukungan Bahasa Indonesia / Inggris serta Light / Dark mode.

---

## Arsitektur

```mermaid
flowchart LR
    User(["Pengguna / Kasir"]) --> Landing["landing/ (Cloudflare Workers - Static Assets)"]
    User --> Web["web/ (Cloudflare Workers - React 19 SPA)"]
    Web --> API["api/ (Cloudflare Workers - Hono)"]
    API --> Auth["Better Auth"]
    API --> D1[("Cloudflare D1 (SQLite)")]
    API --> KV[("Cloudflare KV (Cache & Session)")]
    API --> R2[("Cloudflare R2 (Gambar Produk)")]
    API --> DO["Durable Objects (OrderSyncDO)"]
    API --> Midtrans["Midtrans Payment Gateway"]
```

| Direktori | Tech Stack | Target Deployment |
|-----------|------------|-------------------|
| `api/` | Hono, Drizzle ORM, Better Auth, Zod | Cloudflare Workers (`wrangler deploy`) |
| `web/` | React 19, Vite, TanStack Router & Query, Tailwind CSS 4 | Cloudflare Workers (Static Assets `web/dist`, `wrangler deploy`) |
| `landing/` | Static / Landing Page | Cloudflare Workers (Static Assets `landing/dist`, `wrangler deploy`) |

Daftar lengkap resource Cloudflare/GitHub dan langkah manualnya: [docs/infrastructure.md](docs/infrastructure.md).

---

## Panduan Deploy untuk UMKM (Gratis di Cloudflare)

UMKM dapat menjalankan LokaKas secara mandiri menggunakan **Cloudflare Free Tier**:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/agpprastyo/POS-kasir)

Atau melalui GitHub Actions. **Baca [docs/self-host.md](docs/self-host.md) lengkap lebih dulu dan kerjakan langkah 1–4 di bawah sesuai urutannya** — tanpa mengubah ID D1/KV, `CORS_ORIGIN`, dan `routes` di `wrangler.jsonc` fork Anda, deploy memakai konfigurasi milik repo asli dan akan gagal. Ringkasannya:

1. **Fork Repository** ini ke akun GitHub Anda.
2. **Siapkan Akun Cloudflare**:
   - Daftar/masuk di [dash.cloudflare.com](https://dash.cloudflare.com).
   - Buat D1 `pos-kasir-db-prod`, KV namespace, dan R2 bucket `pos-kasir-assets-prod` (nama dan ID persisnya: [docs/self-host.md](docs/self-host.md) bagian 2).
   - Buat **API Token** (*My Profile → API Tokens → Create Token* dengan template *Edit Cloudflare Workers* serta izin D1, KV, dan R2).
   - Catat **Account ID** Anda.
3. **Tambahkan GitHub Secrets** di repository fork (*Settings → Secrets and variables → Actions*):
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - `BACKUP_PASSPHRASE` (untuk backup D1 sebelum upgrade)
4. **Jalankan Workflow**:
   - Buka tab **Actions → Deploy to Cloudflare → Run workflow**, `environment` = `production`, kolom `ref` kosongkan.
   - Workflow akan otomatis menjalankan migrasi D1 lebih dulu, lalu men-deploy `api/`, `web/`, dan `landing/` sebagai Workers.
   - Setelah deploy pertama, pasang secret Worker API (`BETTER_AUTH_SECRET`, wajib) dan buat akun admin + data awal sekali dari terminal — langkah lengkapnya di [docs/self-host.md](docs/self-host.md) bagian 2 langkah 6–7. Tanpa `BETTER_AUTH_SECRET`, API membalas `500`.
5. **Upgrade berikutnya cukup klik**: baca Upgrade notes rilis tujuan → *Actions → Backup D1 → Run workflow* (unduh artifact) → **Sync fork → Update branch** di halaman fork → *Actions → Deploy to Cloudflare → Run workflow*. Detail dan rollback: [docs/self-host.md](docs/self-host.md) bagian 3–4.
6. **(Opsional) Aktifkan pembayaran Midtrans** dengan akun production sendiri: lihat [docs/self-host-midtrans.md](docs/self-host-midtrans.md). Demo publik memakai Midtrans sandbox.

---

## Local Development

### Prasyarat

- **Node.js** 22+ dan **Bun** 1.2.5+ (workspace: `shared`, `api`, `web`, `landing`)
- **Wrangler CLI** (`npm install -g wrangler`)

### Menjalankan Secara Lokal

```bash
# 1. Clone repository
git clone https://github.com/agpprastyo/POS-kasir.git
cd POS-kasir

# 2. Install semua dependensi dari root (bun workspaces)
bun install

# 3. Jalankan API (Cloudflare Workers + D1 lokal)
cd api
bun run setup:local   # Migrasi D1 lokal + seed data
bun run dev           # Berjalan di http://localhost:8787

# 4. Jalankan Web App (di terminal baru)
cd ../web
bun run dev           # Berjalan di http://localhost:5173

# 5. Jalankan Landing Page (opsional, di terminal baru)
cd ../landing
bun run dev
```

---

## Lisensi

Proyek ini menggunakan lisensi [MIT](LICENSE).
