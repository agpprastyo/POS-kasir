# LokaKas Cloudflare Workers Backend (`api/`)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/agprastyo/POS-kasir/tree/feat/cloudflare-revamp/api)

Backend LokaKas **single-tenant** (1 deployment = 1 bisnis UMKM) yang berjalan 100% di atas **Cloudflare Developer Platform**:

- **Hono** + **Cloudflare Workers** (API & routing)
- **Better Auth** (`better-auth` + Drizzle D1 adapter) dengan role `admin`, `manager`, `cashier` (`/api/auth/*`)
- **Cloudflare D1** + **Drizzle ORM** (Database SQLite terkelola)
- **Cloudflare R2** (Penyimpanan gambar produk, logo toko, dan avatar)
- **Cloudflare KV** (Rate limiting dan cache pengaturan; idempotency key ada di D1 `idempotency_keys`)
- **Durable Objects** (`OrderSyncDO` dengan WebSocket Hibernation API untuk sinkronisasi order real-time)
- **Cron Triggers** (Auto-close shift harian pukul 19:00 UTC)
- **Web Bluetooth Print Data** (`GET /api/v1/orders/:id/print-data` menghasilkan perintah ESC/POS base64 siap cetak)
- **Midtrans Opsional** (Pembayaran tunai & QRIS statis langsung jalan tanpa API key; Midtrans Snap aktif otomatis jika `MIDTRANS_SERVER_KEY` diisi)

---

## Panduan Setup & Deploy untuk UMKM

### 1. Prasyarat

- Akun Cloudflare (Free Tier sudah cukup untuk UMKM)
- Node.js 20+ dan Bun 1.2.5+ (instal dependensi dari root repo)

### 2. Setup Otomatis

```bash
bun install   # di root repo (bun workspaces)
cd api
npx wrangler login
npm run setup -- --env production --dry-run   # rencana saja
npm run setup -- --env production             # buat D1/KV/R2, tulis ID ke wrangler.jsonc, migrasi remote, prompt secret
```
Detail dan opsi: [docs/self-host.md](../docs/self-host.md). Secret (`BETTER_AUTH_SECRET`, `BACKUP_PASSPHRASE`, Midtrans opsional) ditanyakan lewat prompt `wrangler secret put`; skrip tidak pernah membaca nilainya.

### 3. Deploy ke Cloudflare

```bash
npm run deploy -- --env production
npx wrangler d1 execute pos-kasir-db-prod --env production --remote --file=./scripts/seed.sql
```

---

## Perintah Pengembangan

- `npm run dev` — Menjalankan `wrangler dev` secara lokal
- `npm run typecheck` — Validasi TypeScript (`tsc --noEmit`)
- `npm run test` — Menjalankan test dengan Vitest (`@cloudflare/vitest-pool-workers`)
- `npm run typegen` — Regenerate `worker-configuration.d.ts` dari `wrangler.jsonc`
