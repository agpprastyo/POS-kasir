# AGENTS.md — LokaKas (CE)

Monorepo LokaKas POS (`shared/`, `api/`, `web/`, `landing/`, `design/`). `CLAUDE.md` symlink ke file ini.

## Alur kerja

- Issue-first: 1 issue = 1 branch (`feat/<slug>`, `fix/<slug>`, `refactor/<slug>`, `chore/<slug>`) = 1 PR kecil.
- Judul PR: Conventional Commits Inggris (`fix(web): ...`). Isi PR/issue: Bahasa Indonesia. Gunakan `.github/PULL_REQUEST_TEMPLATE.md` dan review dengan `.github/REVIEW_TEMPLATE.md`.
- Sebelum PR menyentuh `web/` atau `landing/`, pastikan seluruh gate lokal lolos:
  - `sh design/check.sh web/src` dan `sh design/check.sh landing/src`
  - `sh design/check-ui-slop.sh --self-test`
  - `sh design/check-ui-slop.sh --baseline design/ui-slop-web-baseline.txt web/src`
  - `sh design/check-ui-slop.sh --baseline design/ui-slop-landing-baseline.txt landing/src`
  - `python3 design/contrast.py` (wajib bila mengubah `design/tokens.css` atau `web/src/styles.css`)
  - `bunx tsc --noEmit`, `bunx biome ci .`, dan unit/E2E test terkait.
- Ratchet baseline (`design/web-baseline.txt`, `design/ui-slop-*-baseline.txt`) **hanya boleh turun**, tidak pernah dinaikkan tanpa persetujuan owner. Skenario PNTC dikelola di Linear PNTC docs (LokaKas CE).

## Guardrail UI Swiss-Industrial (Anti-Slop)

Sumber kebenaran token & warna: [`design/tokens.css`](design/tokens.css) dan [`docs/design-system.md`](docs/design-system.md). Saat mengaudit atau merombak layar UI, gunakan skill `.agents/skills/unslop/SKILL.md` (jika tersedia) tanpa melanggar token Swiss-Industrial LokaKas.

Aturan keras untuk `web/` dan `landing/`:
- **Permukaan & sudut:** hanya `rounded-none` atau `rounded-sharp` (2px); `rounded-round` hanya di primitif `web/src/components/ui/` untuk lingkaran fungsional (avatar, switch, radio, drawer grabber). Tanpa `shadow-*`, tanpa `bg-linear-to-*` / `bg-gradient-to-*`, tanpa blob `blur-xl/2xl/3xl`, tanpa `backdrop-blur-sm+` pada kartu/kontainer.
- **Warna & kontras:** selalu pakai token semantik (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-hairline`, `text-success`, `text-warning`, `text-destructive`). Dilarang warna palet mentah (`text-emerald-500`, `bg-white`, `text-black`, hex mentah).
- **Aksen oranye (`bg-brand` / `text-brand`):** pakai selektif (CTA primer, tab aktif, 1 KPI utama, seri utama grafik). Dilarang *accent spam* pada semua KPI/badge baris tabel dan dilarang `text-brand` untuk teks kecil `< 24px` (kontras gagal WCAG AA).
- **Focus & motion:** fokus wajib solid `focus-visible:ring-ring` (dilarang `ring-ring/30` atau `/50`). Dilarang `transition-all` (pakai `transition-colors` / `transition-transform`), `hover:scale-105+`, dan `animate-pulse`/`animate-bounce` di luar `ui/skeleton.tsx`.
- **Tipografi & angka:** dilarang `font-extrabold`, `text-[0.625rem]` / `< 11px`, `uppercase tracking-widest`, serta `italic` pada metadata/catatan. Semua harga, kuantitas, dan angka metrik wajib `font-mono tabular-nums`.
- **Copy & aset:** nada tenang dan langsung; dilarang tanda seru (`!`) di `web/src/lib/locales/*.json`, dilarang hardcode teks Inggris di UI Indonesia, dilarang aset eksternal demo (`github.com/shadcn.png`, `dundermifflin.com`). Ikon mata uang Rupiah tidak boleh memakai simbol `$` (`DollarSign`).
- **Dark mode:** komponen dan logo SVG harus bereaksi terhadap class `.dark` (token CSS), bukan hanya `@media (prefers-color-scheme: dark)`.

## Guardrail Mobile-First UX (`375×812`)

Jangan membangun layar desktop lalu hanya menumpuknya dengan `flex-col` di mobile. Setiap PR UI di `web/` wajib memenuhi:
- **Navigasi & *thumb zone*:** rute harian utama berada dalam jangkauan ibu jari (Bottom Navigation Bar `< md` + sheet sekunder terkelompok), bukan mengubur semua menu di hamburger kiri atas.
- **Target sentuh & alignment:** seluruh elemen interaktif minimal `44×44px` (`h-11` / `size-11`). Ikon atau prefix (`Rp`) di dalam `Input` wajib `top-1/2 -translate-y-1/2` (bukan `top-2.5`).
- **Tabel responsif (`< md`):** jangan biarkan tabel operasional meluber ratusan piksel ke kanan di dalam `overflow-x-auto`. Sediakan tampilan kartu ringkas `< md` sehingga data inti dan tombol Aksi/Switch terlihat penuh dalam `375px` (dijaga oleh `web/tests/e2e/ui-guardrails.spec.ts`).
- **Batas chrome CRUD (`<= 280px`):** di mobile `375×812`, header + tombol aksi + filter tidak boleh memakan >35% tinggi layar sebelum item data pertama terlihat. Sembunyikan subtitle redundan, pindahkan aksi sekunder (`Ekspor`/`Impor CSV`) ke menu overflow `⋮`, dan gabungkan Search + tombol Filter Drawer dalam 1 baris.
- **Sheet & Popover mobile:** pada `< md`, gunakan Bottom `Drawer` (`web/src/components/ui/drawer.tsx`) untuk pemilih tanggal, keranjang kasir, pilih varian, dan filter — bukan `<Popover>` desktop melayang di pinggir layar. Footer `FormSheet` di mobile memakai `grid-cols-2` full-width.
- **Keyboard mobile:** setiap `<input type="number">` / `<Input type="number">` wajib menyertakan `inputMode="numeric"` (rupiah/integer) atau `inputMode="decimal"` (persentase/desimal).
- **Paginasi mobile (`< md`):** gunakan kontrol `Muat lebih banyak` full-width (`h-11`, minimal 44px) via `NewPagination` (`web/src/components/pagination.tsx`); jangan memakai tombol `size="sm"` di tampilan mobile.
- **Area scroll keranjang / drawer:** kontrol sekunder di atas daftar panjang (mis. `CustomerPicker`, tab tipe pesanan) harus ikut di dalam container `overflow-y-auto`, bukan dipaku di luar sehingga menyempitkan area scroll. Hindari baris ringkasan `Subtotal` redundan bila nilainya sama dengan `Total`.
- **Form angka & satuan:** hindari angka `0` yang menempel di depan (`value === 0 ? "" : value` + `placeholder="0"`) dan selalu sertakan satuan (`%` / `Rp`) yang jelas.
- **Fokus input:** jangan memakai JSX `autoFocus` (diblok Biome `lint/a11y/noAutofocus`); gunakan `ref` kondisional saat input baru dibuka.
