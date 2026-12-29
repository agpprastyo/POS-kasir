## Summary
<!-- Briefly describe the changes made in this PR -->

## Linked Issue
Closes #<!-- issue number -->
<!-- PR parsial (tahap/bagian dari issue): ganti `Closes` dengan `Refs`, lalu tulis komentar progres di issue saat merge. -->

## ClickUp
#<taskId>[review]
<!-- Merge menambah `[complete]` pada baris ini. Tanpa Task: tulis `ClickUp: n/a (alasan)`. -->

## Type of Change
- [ ] Feat (new feature)
- [ ] Fix (bug fix)
- [ ] Chore / Refactor / Docs

## Checklist
- [ ] Lint (`npm run lint` / linter runs without errors)
- [ ] Typecheck (`npm run typecheck` / `tsc --noEmit` passes)
- [ ] Test (`npm test` / unit & integration tests pass)
- [ ] Skenario PNTC baru/diubah (`docs/pntc`) dirujuk ID-nya di test (nama test atau `// PNTC: ID`); `sh scripts/pntc-check.sh` lolos, baseline `pntc/unreferenced-baseline.txt` hanya turun
- [ ] User-facing feature added/removed/changed: `landing/src/i18n.ts` (en + id) updated, or `Landing: n/a` with reason
- [ ] Writes/exports data to storage: bypass via existing public routes checked
- [ ] Self-review completed according to `.github/REVIEW_TEMPLATE.md` standards
- [ ] PR parsial (`Refs #n`): komentar progres di issue sudah ditulis (apa selesai, apa sisa) dan checklist issue dicentang
- [ ] PR yang memindah/mengembalikan isi (layout, section): tabel "ada di versi lama vs di PR ini" sudah ada di body
- [ ] UI changes (`web/` / `landing/`): `sh design/check.sh` dan `sh design/check-ui-slop.sh` lolos (ratchet baseline hanya turun); sudah dicek pada mobile `375×812`, tablet `768×1024`, desktop `1280×800`, dan dark mode
- [ ] Mobile UX (`web/`): tabel `< md` memakai kartu ringkas (tanpa scroll horizontal paksa), picker/filter mobile memakai Bottom `Drawer`, target sentuh `>= 44×44px`, input angka memiliki `inputMode`, dan angka uang memakai `font-mono tabular-nums` (atau `UI: n/a`)
