# Design system

Swiss-Industrial / Hardware Spec Sheet style from issue #79 (PR #82), extracted into one token file.
Tracking issue: #91.

Source of truth: [`design/tokens.css`](../design/tokens.css). Hex colors, fonts and radii are defined only there.

## Status

| Surface   | State                                                      |
| --------- | ---------------------------------------------------------- |
| `landing` | Uses tokens, light and dark mode (this PR).                |
| `web`     | Token bridge (stage 3): shadcn variables map to tokens, light and dark. Screens are restyled in stage 4/5. |

## Use in landing

`landing/src/index.css`:

```css
@import "tailwindcss";
@import "../../design/tokens.css";
```

`landing/vite.config.ts` sets `server.fs.allow` to the repo root so the dev server may read `design/`.
`design/**` is in the `paths` filters of `ci-landing.yml` and of the landing filter in `deploy-cloudflare.yml`.

Tokens become Tailwind utilities through `@theme inline`: `bg-paper`, `bg-panel`, `text-ink`, `text-ink-2`, `border-hairline`, `bg-inverse text-on-inverse`, `bg-accent text-on-accent`, `bg-band text-on-band`, `bg-receipt text-receipt-ink`.
Never write `bg-[#...]` or `text-zinc-*` in components.

## Light mode

Light mode keeps the previous colors exactly. The only visible change against `master` is in `font-mono` areas (keypad SKU and prices, receipt, architecture keys, demo accounts, CLI blocks, footer): they now use JetBrains Mono, as #79 intended. Before, the `.font-mono` rule in `index.css` lost to the Tailwind utility, so mono text fell back to the default monospace stack.

## Dark mode

- Strategy: `.dark` class on `<html>`, `@custom-variant dark (&:is(.dark *))`. Same as `web` (`next-themes`, `attribute="class"`), so the token file works for both.
- Landing default follows `prefers-color-scheme`. The toggle in the top bar stores `light` or `dark` in `localStorage` key `theme`. Without a stored value the page keeps following the system setting.
- An inline script in `landing/index.html` sets the class before first paint (no flash). It reads `localStorage` in its own `try`; if storage throws (blocked cookies, some private modes), it still falls back to `prefers-color-scheme`. `useDark()` in `App.tsx` starts from that class, and the toggle tolerates blocked storage.
- Components use semantic tokens, so they need no `dark:` variants. Token values change under `.dark`.
- The band stays a dark block in both modes. In dark mode it is one step lighter than `paper` (`#18181B` on `#0B0B0C`, 1.11:1) and has a 1px `band-edge` line on top (2.55:1), so it still reads as a separate block. The thermal receipt stays white paper in both modes.

## Tokens

Values per mode. Full contrast table below.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `paper` | `#F2F1EC` | `#0B0B0C` | page background |
| `panel` | `#EAE8E1` | `#232327` | secondary area (keypad) |
| `raised` | `#FFFFFF` | `#343439` | hover surface |
| `pressed` | `#E4E4E7` | `#45454B` | active surface |
| `ink` | `#09090B` (zinc-950) | `#F4F4F5` | body text, headings |
| `ink-2` | `#3F3F46` (zinc-700) | `#D4D4D8` (zinc-300) | secondary text |
| `hairline` | `#B0B0B8` | `#5B5B62` | 1px card, panel, table and sidebar edges (1.7:1 or more on every surface) |
| `control` | `#71717A` (zinc-500) | `#8E8E97` | form control border, off-state fill (switch track); 3:1 on surfaces |
| `inverse` / `on-inverse` | `#09090B` / `#FFFFFF` | `#F4F4F5` / `#09090B` | primary button (not named `solid`: `border-solid` is a Tailwind utility) |
| `accent` / `on-accent` | `#EA580C` / `#09090B` | same | fill with `on-accent` text, 2px lines, big numbers, chart main series: see Accent usage |
| `ring` | `#09090B` | `#EA580C` | focus outline (2px, offset 2px) |
| `success` | `#166534` | `#4ADE80` | status text |
| `warning` | `#92400E` | `#FBBF24` | status text |
| `danger` | `#B91C1C` | `#FA7A7A` | status text |
| `band`, `on-band` (+ `-strong`, `-soft`, `-2`, `-3`) | `#0B0B0C`, `#F4F4F5` ... | `#18181B`, same | technical band, footer |
| `band-raised`, `band-hover`, `band-code` | `#18181B`, `#27272A`, `#09090B` | `#27272A`, `#3F3F46`, `#0B0B0C` | band surfaces |
| `band-line`, `band-line-2` | `#27272A`, `#3F3F46` | `#3F3F46`, `#52525B` | band hairlines (decorative) |
| `band-edge` | `#0B0B0C` | `#52525B` | 1px top edge of the band in dark mode (2.55:1 against `paper`) |
| `receipt`, `receipt-ink`, `receipt-ink-2` | `#FFFFFF`, `#09090B`, `#3F3F46` | same | thermal receipt |

Other tokens:

- Fonts: `--font-sans` (IBM Plex Sans), `--font-mono` (JetBrains Mono).
- Radius: the Tailwind `--radius-*` scale is reset, leaving `rounded-sharp` (2px). `rounded-none` is always available. `rounded-full` is **not** removed: it is a static Tailwind utility that `@theme` cannot disable, so the 2px maximum is enforced by the CI guardrail (`design/check.sh`, see Rules).
- Shadows: the Tailwind shadow scales are reset, so `shadow-sm` and similar produce nothing.
- Motion: `--ds-ease-out`, `--ds-ease-in-out` (reserved, no consumer yet) and a reduced-motion rule that disables animation and transition.
- `success`, `warning`, `danger` have no consumer in landing yet. They are reserved for `web`; their contrast is verified.
- Not defined yet: a type scale and spacing tokens (Tailwind defaults apply). Add them with the `web` bridge if needed.
- Plain custom properties that could clash with shadcn (`--radius`) are prefixed `--ds-`. Most color variables (`--paper`, `--ink`, ...) do not clash with shadcn names (`--background`, `--foreground`, ...). Two do: `--ring` (same meaning in both) and `--accent` (token: orange; shadcn: hover surface). `web` keeps `--accent` orange and points the utility `--color-accent` at `pressed` instead, see Web.
- Sonner toasts take `--normal-bg`, `--normal-text`, `--normal-border` from `raised`, `ink` and `ink` (see `landing/src/App.tsx`).

## Accent usage (#128)

`accent` (`#EA580C`) against `paper` is 3.15:1 (`design/contrast.py`), so it is **never** small text. In `web` the utilities are `bg-brand text-on-brand` (`brand-hover` on hover); `accent` stays the shadcn hover surface (see Web).

| Use | Rule |
| --- | --- |
| Solid fill with `on-accent` text (5.59:1) | primary button (`Button` default), active tab (`TabsTrigger`), active sidebar and mobile menu item, order category tab, status badge (`Badge` default) |
| 2px accent line | left edge of a selected item (`border-l-2 border-l-brand`), underline under the page title (`main h1` in `web/src/styles.css`) |
| Big text | KPI numbers of 24px or more may use `text-brand` (accent on `raised` card is 3.56:1, large text needs 3:1; `design/contrast.py` checks `accent` on `raised`) |
| Chart | main series only |
| Never | body or small text, labels, links, legend text, table cells |

### Charts

- One color family. `--chart-1..4` in `web/src/styles.css` = `accent` (main series), `ink-2`, `control`, `hairline` (other series, neutral). The multicolor palette is gone. A fifth series would repeat a color, so charts show at most 4 series.
- Chrome uses card tokens: grid and axis line `hairline`, tick text `ink-2`, tooltip `card` background, `hairline` border, `ink` text, radius 0, no shadow, cursor `pressed`. Legend text is `ink` (never the series color), forced in `styles.css`. Shared in `web/src/lib/chart-theme.ts` (`SERIES`, `tooltipStyle`, `axisProps`, `gridProps`).
- Payment-method pie: more than 4 series keeps the 3 biggest and merges the rest into one slice named by i18n `common.other` ("Lainnya" / "Other"), `mergeOther()` in `chart-theme.ts`.
- Contrast: `chart-1..3` >= 3:1 on `background` and `card`; `chart-4` (`hairline`, the faint last series) is held to the 1.7:1 border rule. Both modes, in `design/contrast.py`.

## Contrast (WCAG 2.x)

Rules: text >= 4.5:1, focus ring and UI boundaries >= 3:1. Focus is always a solid `ring-ring` (never `ring-ring/30` or `/50`, a translucent halo drops under 3:1); `input-group`, `input-otp`, `navigation-menu`, `slider` and `scroll-area` follow this (#106). Hairlines are decorative; every control that sits on one also has a text label or a stronger border (`ink`/`ring`).
Border and surface thresholds (issue #107, project rules, both modes, checked by `design/contrast.py`):

| Check | Min | Why |
|---|---|---|
| `hairline` vs `paper`, `panel`, `raised` | 1.7 | card, sidebar, table and panel edges visible at a glance |
| dark: `panel` vs `paper`, `raised` vs `panel` | 1.25 | adjacent surface levels read as separate layers |
| light: same adjacent pairs | 1.05 | regression guard only; white cards on paper already read through the border |
| `control` vs `paper`, `panel`, `raised` | 3 | form control border (WCAG non-text) |

Dark ratios, before then after #107: `hairline` vs `paper` 1.32 to 2.92, vs `panel` 1.22 to 2.32, vs `raised` 1.14 to 1.84; `panel` vs `paper` 1.08 to 1.26, `raised` vs `panel` 1.08 to 1.26. Light `hairline` vs `paper` 1.31 to 1.90. Dark `danger` moved to `#FA7A7A` so it stays 4.5:1 on the lighter `raised` card.

Rows with Min 1.05 to 2 are project rules for telling regions apart (band against page), not WCAG requirements. Generated by `python3 design/contrast.py` (reads `design/tokens.css`, exits 1 if a pair fails). Re-run it and paste the output when a token changes.

| Mode | Foreground | Background | FG | BG | Ratio | Min | Pass |
|---|---|---|---|---|---|---|---|
| light | `ink` | `paper` | #09090b | #f2f1ec | 17.59 | 4.5 | yes |
| light | `ink-2` | `paper` | #3f3f46 | #f2f1ec | 9.23 | 4.5 | yes |
| light | `ink` | `panel` | #09090b | #eae8e1 | 16.23 | 4.5 | yes |
| light | `ink-2` | `panel` | #3f3f46 | #eae8e1 | 8.52 | 4.5 | yes |
| light | `ink` | `raised` | #09090b | #ffffff | 19.90 | 4.5 | yes |
| light | `ink-2` | `raised` | #3f3f46 | #ffffff | 10.44 | 4.5 | yes |
| light | `ink` | `pressed` | #09090b | #e4e4e7 | 15.68 | 4.5 | yes |
| light | `ink-2` | `pressed` | #3f3f46 | #e4e4e7 | 8.23 | 4.5 | yes |
| light | `success` | `paper` | #166534 | #f2f1ec | 6.30 | 4.5 | yes |
| light | `warning` | `paper` | #92400e | #f2f1ec | 6.27 | 4.5 | yes |
| light | `danger` | `paper` | #b91c1c | #f2f1ec | 5.72 | 4.5 | yes |
| light | `ring` | `paper` | #09090b | #f2f1ec | 17.59 | 3 | yes |
| light | `success` | `panel` | #166534 | #eae8e1 | 5.82 | 4.5 | yes |
| light | `warning` | `panel` | #92400e | #eae8e1 | 5.78 | 4.5 | yes |
| light | `danger` | `panel` | #b91c1c | #eae8e1 | 5.28 | 4.5 | yes |
| light | `ring` | `panel` | #09090b | #eae8e1 | 16.23 | 3 | yes |
| light | `on-inverse` | `inverse` | #ffffff | #09090b | 19.90 | 4.5 | yes |
| light | `on-inverse` | `inverse-hover` | #ffffff | #27272a | 14.89 | 4.5 | yes |
| light | `inverse` | `paper` | #09090b | #f2f1ec | 17.59 | 3 | yes |
| light | `on-accent` | `accent` | #09090b | #ea580c | 5.59 | 4.5 | yes |
| light | `on-accent` | `accent-hover` | #09090b | #ff6900 | 6.89 | 4.5 | yes |
| light | `accent` | `paper` | #ea580c | #f2f1ec | 3.15 | 3 | yes |
| light | `accent` | `raised` | #ea580c | #ffffff | 3.56 | 3 | yes |
| light | `on-band` | `band` | #f4f4f5 | #0b0b0c | 17.90 | 4.5 | yes |
| light | `on-band` | `band-code` | #f4f4f5 | #09090b | 18.10 | 4.5 | yes |
| light | `on-band-strong` | `band` | #ffffff | #0b0b0c | 19.67 | 4.5 | yes |
| light | `on-band-strong` | `band-code` | #ffffff | #09090b | 19.90 | 4.5 | yes |
| light | `on-band-soft` | `band` | #e4e4e7 | #0b0b0c | 15.50 | 4.5 | yes |
| light | `on-band-soft` | `band-code` | #e4e4e7 | #09090b | 15.68 | 4.5 | yes |
| light | `on-band-2` | `band` | #d4d4d8 | #0b0b0c | 13.31 | 4.5 | yes |
| light | `on-band-2` | `band-code` | #d4d4d8 | #09090b | 13.46 | 4.5 | yes |
| light | `on-band-3` | `band` | #9f9fa9 | #0b0b0c | 7.50 | 4.5 | yes |
| light | `on-band-3` | `band-code` | #9f9fa9 | #09090b | 7.59 | 4.5 | yes |
| light | `on-band` | `band-raised` | #f4f4f5 | #18181b | 16.12 | 4.5 | yes |
| light | `on-band` | `band-hover` | #f4f4f5 | #27272a | 13.55 | 4.5 | yes |
| light | `on-band-strong` | `band-raised` | #ffffff | #18181b | 17.72 | 4.5 | yes |
| light | `on-band-strong` | `band-hover` | #ffffff | #27272a | 14.89 | 4.5 | yes |
| light | `on-band-soft` | `band-raised` | #e4e4e7 | #18181b | 13.96 | 4.5 | yes |
| light | `on-band-soft` | `band-hover` | #e4e4e7 | #27272a | 11.74 | 4.5 | yes |
| light | `on-band-2` | `band-raised` | #d4d4d8 | #18181b | 11.99 | 4.5 | yes |
| light | `on-band-2` | `band-hover` | #d4d4d8 | #27272a | 10.08 | 4.5 | yes |
| light | `accent` | `band` | #ea580c | #0b0b0c | 5.53 | 3 | yes |
| light | `accent` | `band-raised` | #ea580c | #18181b | 4.98 | 3 | yes |
| light | `band` | `paper` | #0b0b0c | #f2f1ec | 17.40 | 1.1 | yes |
| light | `band-raised` | `band` | #18181b | #0b0b0c | 1.11 | 1.1 | yes |
| light | `band-edge` | `paper` | #0b0b0c | #f2f1ec | 17.40 | 2 | yes |
| light | `control` | `paper` | #71717a | #f2f1ec | 4.27 | 3 | yes |
| light | `control` | `panel` | #71717a | #eae8e1 | 3.94 | 3 | yes |
| light | `control` | `raised` | #71717a | #ffffff | 4.83 | 3 | yes |
| light | `receipt-ink` | `receipt` | #09090b | #ffffff | 19.90 | 4.5 | yes |
| light | `receipt-ink-2` | `receipt` | #3f3f46 | #ffffff | 10.44 | 4.5 | yes |
| dark | `ink` | `paper` | #f4f4f5 | #0b0b0c | 17.90 | 4.5 | yes |
| dark | `ink-2` | `paper` | #d4d4d8 | #0b0b0c | 13.31 | 4.5 | yes |
| dark | `ink` | `panel` | #f4f4f5 | #232327 | 14.25 | 4.5 | yes |
| dark | `ink-2` | `panel` | #d4d4d8 | #232327 | 10.59 | 4.5 | yes |
| dark | `ink` | `raised` | #f4f4f5 | #343439 | 11.26 | 4.5 | yes |
| dark | `ink-2` | `raised` | #d4d4d8 | #343439 | 8.38 | 4.5 | yes |
| dark | `ink` | `pressed` | #f4f4f5 | #45454b | 8.66 | 4.5 | yes |
| dark | `ink-2` | `pressed` | #d4d4d8 | #45454b | 6.44 | 4.5 | yes |
| dark | `success` | `paper` | #4ade80 | #0b0b0c | 11.29 | 4.5 | yes |
| dark | `warning` | `paper` | #fbbf24 | #0b0b0c | 11.79 | 4.5 | yes |
| dark | `danger` | `paper` | #fa7a7a | #0b0b0c | 7.62 | 4.5 | yes |
| dark | `ring` | `paper` | #ea580c | #0b0b0c | 5.53 | 3 | yes |
| dark | `success` | `panel` | #4ade80 | #232327 | 8.99 | 4.5 | yes |
| dark | `warning` | `panel` | #fbbf24 | #232327 | 9.38 | 4.5 | yes |
| dark | `danger` | `panel` | #fa7a7a | #232327 | 6.06 | 4.5 | yes |
| dark | `ring` | `panel` | #ea580c | #232327 | 4.40 | 3 | yes |
| dark | `on-inverse` | `inverse` | #09090b | #f4f4f5 | 18.10 | 4.5 | yes |
| dark | `on-inverse` | `inverse-hover` | #09090b | #d4d4d8 | 13.46 | 4.5 | yes |
| dark | `inverse` | `paper` | #f4f4f5 | #0b0b0c | 17.90 | 3 | yes |
| dark | `on-accent` | `accent` | #09090b | #ea580c | 5.59 | 4.5 | yes |
| dark | `on-accent` | `accent-hover` | #09090b | #ff6900 | 6.89 | 4.5 | yes |
| dark | `accent` | `paper` | #ea580c | #0b0b0c | 5.53 | 3 | yes |
| dark | `accent` | `raised` | #ea580c | #343439 | 3.48 | 3 | yes |
| dark | `on-band` | `band` | #f4f4f5 | #18181b | 16.12 | 4.5 | yes |
| dark | `on-band` | `band-code` | #f4f4f5 | #0b0b0c | 17.90 | 4.5 | yes |
| dark | `on-band-strong` | `band` | #ffffff | #18181b | 17.72 | 4.5 | yes |
| dark | `on-band-strong` | `band-code` | #ffffff | #0b0b0c | 19.67 | 4.5 | yes |
| dark | `on-band-soft` | `band` | #e4e4e7 | #18181b | 13.96 | 4.5 | yes |
| dark | `on-band-soft` | `band-code` | #e4e4e7 | #0b0b0c | 15.50 | 4.5 | yes |
| dark | `on-band-2` | `band` | #d4d4d8 | #18181b | 11.99 | 4.5 | yes |
| dark | `on-band-2` | `band-code` | #d4d4d8 | #0b0b0c | 13.31 | 4.5 | yes |
| dark | `on-band-3` | `band` | #9f9fa9 | #18181b | 6.75 | 4.5 | yes |
| dark | `on-band-3` | `band-code` | #9f9fa9 | #0b0b0c | 7.50 | 4.5 | yes |
| dark | `on-band` | `band-raised` | #f4f4f5 | #27272a | 13.55 | 4.5 | yes |
| dark | `on-band` | `band-hover` | #f4f4f5 | #3f3f46 | 9.50 | 4.5 | yes |
| dark | `on-band-strong` | `band-raised` | #ffffff | #27272a | 14.89 | 4.5 | yes |
| dark | `on-band-strong` | `band-hover` | #ffffff | #3f3f46 | 10.44 | 4.5 | yes |
| dark | `on-band-soft` | `band-raised` | #e4e4e7 | #27272a | 11.74 | 4.5 | yes |
| dark | `on-band-soft` | `band-hover` | #e4e4e7 | #3f3f46 | 8.23 | 4.5 | yes |
| dark | `on-band-2` | `band-raised` | #d4d4d8 | #27272a | 10.08 | 4.5 | yes |
| dark | `on-band-2` | `band-hover` | #d4d4d8 | #3f3f46 | 7.07 | 4.5 | yes |
| dark | `accent` | `band` | #ea580c | #18181b | 4.98 | 3 | yes |
| dark | `accent` | `band-raised` | #ea580c | #27272a | 4.18 | 3 | yes |
| dark | `band` | `paper` | #18181b | #0b0b0c | 1.11 | 1.1 | yes |
| dark | `band-raised` | `band` | #27272a | #18181b | 1.19 | 1.1 | yes |
| dark | `band-edge` | `paper` | #52525b | #0b0b0c | 2.55 | 2 | yes |
| dark | `control` | `paper` | #8e8e97 | #0b0b0c | 6.06 | 3 | yes |
| dark | `control` | `panel` | #8e8e97 | #232327 | 4.82 | 3 | yes |
| dark | `control` | `raised` | #8e8e97 | #343439 | 3.81 | 3 | yes |
| dark | `receipt-ink` | `receipt` | #09090b | #ffffff | 19.90 | 4.5 | yes |
| dark | `receipt-ink-2` | `receipt` | #3f3f46 | #ffffff | 10.44 | 4.5 | yes |
| light | `hairline` | `paper` | #b0b0b8 | #f2f1ec | 1.90 | 1.7 | yes |
| light | `hairline` | `panel` | #b0b0b8 | #eae8e1 | 1.76 | 1.7 | yes |
| light | `hairline` | `raised` | #b0b0b8 | #ffffff | 2.15 | 1.7 | yes |
| light | `panel` | `paper` | #eae8e1 | #f2f1ec | 1.08 | 1.05 | yes |
| light | `raised` | `panel` | #ffffff | #eae8e1 | 1.23 | 1.05 | yes |
| dark | `hairline` | `paper` | #5b5b62 | #0b0b0c | 2.92 | 1.7 | yes |
| dark | `hairline` | `panel` | #5b5b62 | #232327 | 2.32 | 1.7 | yes |
| dark | `hairline` | `raised` | #5b5b62 | #343439 | 1.84 | 1.7 | yes |
| dark | `panel` | `paper` | #232327 | #0b0b0c | 1.26 | 1.25 | yes |
| dark | `raised` | `panel` | #343439 | #232327 | 1.26 | 1.25 | yes |
| light | shadcn `foreground` | `background` | #09090b | #f2f1ec | 17.59 | 4.5 | yes |
| light | shadcn `card-foreground` | `card` | #09090b | #ffffff | 19.90 | 4.5 | yes |
| light | shadcn `popover-foreground` | `popover` | #09090b | #ffffff | 19.90 | 4.5 | yes |
| light | shadcn `secondary-foreground` | `secondary` | #09090b | #eae8e1 | 16.23 | 4.5 | yes |
| light | shadcn `muted-foreground` | `muted` | #3f3f46 | #eae8e1 | 8.52 | 4.5 | yes |
| light | shadcn `muted-foreground` | `background` | #3f3f46 | #f2f1ec | 9.23 | 4.5 | yes |
| light | shadcn `muted-foreground` | `card` | #3f3f46 | #ffffff | 10.44 | 4.5 | yes |
| light | shadcn `accent-foreground` | `accent` | #09090b | #e4e4e7 | 15.68 | 4.5 | yes |
| light | shadcn `primary-foreground` | `primary` | #ffffff | #09090b | 19.90 | 4.5 | yes |
| light | shadcn `destructive-foreground` | `destructive` | #ffffff | #b91c1c | 6.47 | 4.5 | yes |
| light | shadcn `sidebar-foreground` | `sidebar` | #09090b | #eae8e1 | 16.23 | 4.5 | yes |
| light | shadcn `sidebar-primary-foreground` | `sidebar-primary` | #ffffff | #09090b | 19.90 | 4.5 | yes |
| light | shadcn `sidebar-accent-foreground` | `sidebar-accent` | #09090b | #e4e4e7 | 15.68 | 4.5 | yes |
| light | shadcn `destructive` | `background` | #b91c1c | #f2f1ec | 5.72 | 4.5 | yes |
| light | shadcn `destructive` | `card` | #b91c1c | #ffffff | 6.47 | 4.5 | yes |
| light | shadcn `destructive` | `muted` | #b91c1c | #eae8e1 | 5.28 | 4.5 | yes |
| light | shadcn `destructive` | `sidebar` | #b91c1c | #eae8e1 | 5.28 | 4.5 | yes |
| light | shadcn `ring` | `background` | #09090b | #f2f1ec | 17.59 | 3 | yes |
| light | shadcn `input` | `background` | #71717a | #f2f1ec | 4.27 | 3 | yes |
| light | shadcn `ring` | `card` | #09090b | #ffffff | 19.90 | 3 | yes |
| light | shadcn `input` | `card` | #71717a | #ffffff | 4.83 | 3 | yes |
| light | shadcn `ring` | `muted` | #09090b | #eae8e1 | 16.23 | 3 | yes |
| light | shadcn `input` | `muted` | #71717a | #eae8e1 | 3.94 | 3 | yes |
| light | shadcn `ring` | `popover` | #09090b | #ffffff | 19.90 | 3 | yes |
| light | shadcn `input` | `popover` | #71717a | #ffffff | 4.83 | 3 | yes |
| light | shadcn `sidebar-ring` | `sidebar` | #09090b | #eae8e1 | 16.23 | 3 | yes |
| light | shadcn `primary` | `background` | #09090b | #f2f1ec | 17.59 | 3 | yes |
| light | shadcn `chart-1` | `background` | #ea580c | #f2f1ec | 3.15 | 3 | yes |
| light | shadcn `chart-1` | `card` | #ea580c | #ffffff | 3.56 | 3 | yes |
| light | shadcn `chart-2` | `background` | #3f3f46 | #f2f1ec | 9.23 | 3 | yes |
| light | shadcn `chart-2` | `card` | #3f3f46 | #ffffff | 10.44 | 3 | yes |
| light | shadcn `chart-3` | `background` | #71717a | #f2f1ec | 4.27 | 3 | yes |
| light | shadcn `chart-3` | `card` | #71717a | #ffffff | 4.83 | 3 | yes |
| light | shadcn `chart-4` | `background` | #b0b0b8 | #f2f1ec | 1.90 | 1.7 | yes |
| light | shadcn `chart-4` | `card` | #b0b0b8 | #ffffff | 2.15 | 1.7 | yes |
| dark | shadcn `foreground` | `background` | #f4f4f5 | #0b0b0c | 17.90 | 4.5 | yes |
| dark | shadcn `card-foreground` | `card` | #f4f4f5 | #343439 | 11.26 | 4.5 | yes |
| dark | shadcn `popover-foreground` | `popover` | #f4f4f5 | #343439 | 11.26 | 4.5 | yes |
| dark | shadcn `secondary-foreground` | `secondary` | #f4f4f5 | #232327 | 14.25 | 4.5 | yes |
| dark | shadcn `muted-foreground` | `muted` | #d4d4d8 | #232327 | 10.59 | 4.5 | yes |
| dark | shadcn `muted-foreground` | `background` | #d4d4d8 | #0b0b0c | 13.31 | 4.5 | yes |
| dark | shadcn `muted-foreground` | `card` | #d4d4d8 | #343439 | 8.38 | 4.5 | yes |
| dark | shadcn `accent-foreground` | `accent` | #f4f4f5 | #45454b | 8.66 | 4.5 | yes |
| dark | shadcn `primary-foreground` | `primary` | #09090b | #f4f4f5 | 18.10 | 4.5 | yes |
| dark | shadcn `destructive-foreground` | `destructive` | #09090b | #fa7a7a | 7.70 | 4.5 | yes |
| dark | shadcn `sidebar-foreground` | `sidebar` | #f4f4f5 | #232327 | 14.25 | 4.5 | yes |
| dark | shadcn `sidebar-primary-foreground` | `sidebar-primary` | #09090b | #f4f4f5 | 18.10 | 4.5 | yes |
| dark | shadcn `sidebar-accent-foreground` | `sidebar-accent` | #f4f4f5 | #45454b | 8.66 | 4.5 | yes |
| dark | shadcn `destructive` | `background` | #fa7a7a | #0b0b0c | 7.62 | 4.5 | yes |
| dark | shadcn `destructive` | `card` | #fa7a7a | #343439 | 4.79 | 4.5 | yes |
| dark | shadcn `destructive` | `muted` | #fa7a7a | #232327 | 6.06 | 4.5 | yes |
| dark | shadcn `destructive` | `sidebar` | #fa7a7a | #232327 | 6.06 | 4.5 | yes |
| dark | shadcn `ring` | `background` | #ea580c | #0b0b0c | 5.53 | 3 | yes |
| dark | shadcn `input` | `background` | #8e8e97 | #0b0b0c | 6.06 | 3 | yes |
| dark | shadcn `ring` | `card` | #ea580c | #343439 | 3.48 | 3 | yes |
| dark | shadcn `input` | `card` | #8e8e97 | #343439 | 3.81 | 3 | yes |
| dark | shadcn `ring` | `muted` | #ea580c | #232327 | 4.40 | 3 | yes |
| dark | shadcn `input` | `muted` | #8e8e97 | #232327 | 4.82 | 3 | yes |
| dark | shadcn `ring` | `popover` | #ea580c | #343439 | 3.48 | 3 | yes |
| dark | shadcn `input` | `popover` | #8e8e97 | #343439 | 3.81 | 3 | yes |
| dark | shadcn `sidebar-ring` | `sidebar` | #ea580c | #232327 | 4.40 | 3 | yes |
| dark | shadcn `primary` | `background` | #f4f4f5 | #0b0b0c | 17.90 | 3 | yes |
| dark | shadcn `chart-1` | `background` | #ea580c | #0b0b0c | 5.53 | 3 | yes |
| dark | shadcn `chart-1` | `card` | #ea580c | #343439 | 3.48 | 3 | yes |
| dark | shadcn `chart-2` | `background` | #d4d4d8 | #0b0b0c | 13.31 | 3 | yes |
| dark | shadcn `chart-2` | `card` | #d4d4d8 | #343439 | 8.38 | 3 | yes |
| dark | shadcn `chart-3` | `background` | #8e8e97 | #0b0b0c | 6.06 | 3 | yes |
| dark | shadcn `chart-3` | `card` | #8e8e97 | #343439 | 3.81 | 3 | yes |
| dark | shadcn `chart-4` | `background` | #5b5b62 | #0b0b0c | 2.92 | 1.7 | yes |
| dark | shadcn `chart-4` | `card` | #5b5b62 | #343439 | 1.84 | 1.7 | yes |

## Rules (from #79)

Do:

- One 1px hairline grid (`border-hairline`, `divide-hairline`). Blocks attach to the grid.
- Square corners. `rounded-none` or at most `rounded-sharp` (2px).
- Exception (token level): `rounded-round` (`--radius-round`) for elements that must be a circle: avatar, switch track and thumb, radio, drawer grabber, scrollbar thumb. Reason: a square avatar/radio/switch loses its meaning. Use it only in `web/src/components/ui/` primitives; never `rounded-full`.
- Text only in `ink` / `ink-2` on light surfaces, `on-band*` on the band.
- Varied vertical rhythm between blocks.
- Visible focus (`:focus-visible` outline from `--ring`), keyboard operable tabs, `aria-label` on icon-only buttons, `aria-pressed` on toggles.
- Icons only on small actions (arrow, copy, print, theme toggle).
- Add a token (and a pair in `design/contrast.py`) before using a new color.

Don't:

- `rounded-md|lg|xl|2xl|full`, any `shadow-*`.
- `text-zinc-500`, `text-zinc-600` (fail contrast on `paper`/`panel`).
- Arbitrary hex classes (`bg-[#...]`, `text-[#...]`, `border-[#...]`).
- Floating cards, pill badges, eyebrow text, numbering, icon lists for features or architecture.
- Uniform `py-20 sm:py-24` section padding.

Check (enforced in CI by `ci-landing.yml`, step "Design guardrail"):

```sh
sh design/check.sh landing/src   # default dir; pass more dirs, e.g. web/src once its baseline is zero
```

`design/check.sh` (POSIX sh + grep) scans `.ts`, `.tsx`, `.js`, `.jsx`, `.css`, `.html` under the given directories, skips `design/tokens.css` (also when the argument is `design`), prints `file:line:match` and exits 1 on:

- `rounded-(md|lg|xl|2xl|3xl|full)` and side variants `rounded-(t|b|l|r|s|e|tl|tr|bl|br)-...`
- `rounded-[...]` (arbitrary radius)
- `shadow-`
- `text-zinc-(500|600)`
- arbitrary hex classes `[#...]` (3 to 8 hex digits), including `[#000]`
- `rgb(`, `rgba(`, `hsl(`, `hsla(`, `oklch(`
- any other hex literal (`#F2F1EC`, `#fff`)

Exceptions for the hex-literal rule only:

- `#000` and `#0000` (alpha masks such as the receipt zigzag in `index.css`). They carry no palette color.
- `//` line comments (`// see #123`), `href="#anchor"`, `&#169;`, and `#` preceded by a letter, digit or `/` (`a#abc123`, URL fragments). So `href="#add"` passes.

Known false negatives (not checked, review by eye): named colors (`color: red`), other Tailwind palettes (`text-slate-500`, `bg-red-500`), bare `shadow`, CSS `border-radius` / `box-shadow` declarations, a hex written inside `href="#fff"` (treated as an anchor), hex in other file types (`.scss`, `.svg`, `.md`). Add a pattern to `design/check.sh` when one of these shows up.

## Logo (LokaKas)

Monogram "L" in a square, one orange accent square, no radius, no gradient. Source: `web/public/logo.svg` (copy in `landing/public/logo.svg`).

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>.bg{fill:#09090b}.l{fill:#f2f1ec}@media (prefers-color-scheme:dark){.bg{fill:#f4f4f5}.l{fill:#09090b}}</style><rect class="bg" width="64" height="64"/><path class="l" d="M16 12h10v30h22v10H16z"/><rect fill="#ea580c" x="34" y="14" width="14" height="14"/></svg>
```

- Colors: `--ink` #09090b, `--paper` #f2f1ec, `--accent` #ea580c. In dark mode the tile inverts (light tile, dark L); the accent square stays.
- Wordmark: "LokaKas" in JetBrains Mono semibold, mixed case, next to the logo with a 8-12px gap.
- Minimum size: 24px for the logo with the accent square. Below 24px use the favicon variant.
- Favicon variant (`favicon.svg`, `favicon.ico` 16/32/48): same tile and "L" but thicker strokes and no accent square, which is too small to read at 16px.
- Touch and install icons (`apple-touch-icon.png` 180, `logo192.png`, `logo512.png`): dark tile, mark scaled to 90% (maskable safe zone for 192/512), `og.png` 1200x630 for link previews. Rendered with headless Chromium from the SVG; no tooling is kept in the repo.
- Logo inside the web header uses `<img src="/logo.svg" alt="">` next to the text name (decorative, the text is the label). A store-uploaded logo (`app_logo`) replaces the mark, not the name logic.

## Component patterns

Hairline grid, spec strip (4 columns, divided), dark band (architecture table, demo tabs, CLI block), square buttons (`inverse`, outline `ink`, accent), tabs with 2px accent underline, thermal receipt (`receipt` tokens, zigzag mask). See `landing/src/App.tsx`.

## Web

`web/src/styles.css` imports `../../design/tokens.css` (after `tailwindcss`, `tw-animate-css`, `shadcn/tailwind.css`). `web/vite.config.ts` sets `server.fs.allow` to the repo root. The same `design/**` is in `paths` of `ci-web.yml` and in the `web` filter of `deploy-cloudflare.yml`.

### shadcn variable mapping

Defined once in `:root` (tokens already switch under `.dark`, so there is no `.dark` block in `styles.css`).

| shadcn variable | Token |
| --- | --- |
| `--background` / `--foreground` | `paper` / `ink` |
| `--card`, `--popover` (+ `-foreground`) | `raised` / `ink` |
| `--primary` / `--primary-foreground` | `inverse` / `on-inverse` |
| `--secondary`, `--muted` | `panel` (text `ink`, muted text `ink-2`) |
| `--accent` / `--accent-foreground` | `pressed` / `ink` (shadcn accent is the hover and focus surface; set in `@theme inline`) |
| `--destructive` / `-foreground` | `danger` / `on-inverse` |
| `--border`, `--sidebar-border` | `hairline` |
| `--input` | `control` (new token, `#71717A`, form control border and off-state fill) |
| `--ring`, `--sidebar-ring` | `ring` |
| `--chart-1..4` | `accent`, `ink-2`, `control`, `hairline` (one color family, see Accent usage) |
| `--sidebar`, `--sidebar-foreground` | `panel` / `ink` |
| `--sidebar-primary` (+ `-foreground`) | `inverse` / `on-inverse` |
| `--sidebar-accent` (+ `-foreground`) | `pressed` / `ink` |
| `--radius`, `--radius-sm` ... `--radius-4xl` | `--radius-sharp` (2px), so `rounded-md/lg/xl/2xl` render 2px |
| `--font-sans`, `--font-heading` | IBM Plex Sans (JetBrains Mono for `font-mono`) |

Notes:

- The indigo/amber palette, `DM Sans`, `Plus Jakarta Sans` and their `@fontsource-variable` packages are removed. Fonts are self-hosted in `web` (#106): `@fontsource/ibm-plex-sans` 400/500/600/700 and `@fontsource/jetbrains-mono` 400/500/600, `latin` subset only, imported in `web/src/main.tsx`; no request to `fonts.googleapis.com` or `fonts.gstatic.com` (landing still uses Google Fonts).
- `--color-amber` stays as an alias of the orange `accent` so old `bg-amber/10 text-amber` classes keep working. Remove it when stage 4/5 drops them.
- Shadows: tokens reset the Tailwind shadow scales, so `shadow-*` produce nothing in `web` already.
- `rounded-full` is not removable by `@theme`: pills and circles stay round until the screens are restyled. This is the main visible leftover.
- `ui/` components keep their class names. Other hard-coded colors (`#10B981` toasts, `bg-white`) are baseline violations for stage 4/5.
- Contrast: `design/contrast.py` also reads the `:root` mapping and checks the shadcn pairs (foreground, card, popover, secondary, muted on background/card/muted, accent, primary, destructive text and button, sidebar, ring and input border at 3:1 on background/card/muted/popover, charts at 3:1) in both modes. All pass AA. Run it and paste the output into the table when a token or mapping changes.

### Dark mode and storage

`next-themes` (`attribute="class"`, `defaultTheme="system"`) keeps the `.dark` class, and `ThemeToggle` offers light, dark and system. `next-themes` already stores the choice in `localStorage` key `theme`, the same key as landing, so existing preferences carry over and no migration is needed. It additionally stores `system`; landing treats any value other than `dark`/`light` as "follow the system", so both apps agree. `web/index.html` has the same inline anti-flash script as landing, so the class is set before first paint.

### Migrated screens (stage 4)

Zero violations of `design/check.sh`:

- Order (POS): `routes/$locale/_dashboard.order.tsx`, `components/orders/*`, `components/payment/PaymentDialog.tsx`. Numbers and prices use `font-mono`; cashier buttons (qty +/-, remove, Bayar, payment) are at least 44px high. Web `Button`, `Input`, `Select`, tabs and menu items default to `h-11` (44px); on tablet (768px) the order cart stays a sheet and the side cart appears from `lg` (1024px).

`design/check.sh` takes directories only, so the route file is checked from a copy: `mkdir -p /tmp/chk && cp "web/src/routes/\$locale/_dashboard.order.tsx" /tmp/chk && sh design/check.sh web/src/components/orders web/src/components/payment /tmp/chk`.

### Guardrail baseline

`sh design/check.sh web/src` is gated in CI by a ratchet baseline (see Web baseline below). Baseline at this PR: **280 violations in 96 files** (106 in `components/ui/`, 174 elsewhere): about 220 forbidden `rounded-*`, 65 `shadow-*`, 13 arbitrary `rounded-[...]`, and chart/toast hex colors. Stage 4/5 bring it to zero, then add `web/src` to the CI step in `ci-web.yml`.

### Web baseline

CI (`ci-web.yml`, step "Design violation baseline (Web)") counts the `sh design/check.sh web/src` output lines and compares them with `design/web-baseline.txt`. Count above the baseline fails; count below prints a notice: lower the file to the new count in the same PR. Ratchet: the baseline only goes down, never up without owner approval. Landing stays strict at 0.

## UI slop & mobile-first guardrails (#840-#859)

`design/check.sh` guards token syntax (radii, shadows, hex literals) and is held at `0` in both `landing/src` and `web/src`. A second static gate, **`design/check-ui-slop.sh`**, guards against recurring visual slop and mobile regressions that valid Tailwind classes can still introduce:

```sh
sh design/check-ui-slop.sh --self-test
sh design/check-ui-slop.sh --baseline design/ui-slop-web-baseline.txt web/src
sh design/check-ui-slop.sh --baseline design/ui-slop-landing-baseline.txt landing/src
```

Rules enforced by `design/check-ui-slop.sh`:

| Rule ID | Forbidden pattern | Replacement |
| --- | --- | --- |
| `translucent-focus-ring` | `ring-ring/30`, `ring-ring/50`, etc. | Solid `focus-visible:ring-ring` (WCAG 3:1) |
| `raw-palette-color` | Raw Tailwind palettes (`text-emerald-500`, `bg-blue-500`, `bg-white`, `text-black`) | Semantic tokens (`text-success`, `bg-card`, `text-foreground`) |
| `gradient-or-blur-blob` | `bg-linear-to-*`, `bg-gradient-to-*`, `blur-xl/2xl/3xl`, `backdrop-blur-sm+` | Flat `bg-background` / `bg-card` + `border-hairline` |
| `transition-all` | `transition-all` | Scoped transitions (`transition-colors`, `transition-transform`) |
| `scale-hover-slop` | `hover:scale-105+`, `group-hover:scale-105+` | Subtle color/border response (`transition-colors`) |
| `pulse-or-bounce` | `animate-pulse` / `animate-bounce` (except `ui/skeleton.tsx`) | Static semantic status dot (`bg-success` / `bg-destructive`) |
| `tracked-uppercase` | `tracking-widest` or `uppercase` + `tracking-wider` | Calm sentence case (`text-xs` / `text-sm font-medium`) |
| `font-extrabold` | `font-extrabold` (800 weight is not loaded) | `font-semibold` or `font-bold` |
| `micro-text` | `text-[0.625rem]`, `text-[10px]`, `< 11px` | `text-xs` (12px) minimum for touch readability |
| `external-demo-asset` | `github.com/shadcn.png`, `dundermifflin.com` | Local `<AvatarFallback>` / realistic localized placeholders |
| `misaligned-input-icon` | `absolute ... top-2.5` inside `h-11` inputs | `top-1/2 -translate-y-1/2` |
| `number-input-no-inputmode` | `<Input type="number">` without `inputMode` | Add `inputMode="numeric"` (currency/int) or `inputMode="decimal"` |
| `locale-exclamation` | `!` in `web/src/lib/locales/*.json` | Calm, exclamation-free copy |

Ratchet & escape hatch:
- Known findings tracked in `#840`–`#859` are recorded per `<file> <rule> <count>` in `design/ui-slop-web-baseline.txt` and `design/ui-slop-landing-baseline.txt`.
- Any **new** violation or count increase fails CI immediately. Any fixed violation fails CI until the baseline file is shrunk (`sh design/check-ui-slop.sh --print-baseline <dir>`).
- For a genuinely justified exception, place `// ui-guard-ignore: <rule-id> (<reason>)` on the same or preceding line.

### Runtime mobile-UX guardrail (`web/tests/e2e/ui-guardrails.spec.ts`)

Playwright enforces layout invariants at `375×812` that static checks and `overflow.spec.ts` (which skips `overflow-x: auto` wrappers) cannot catch:
- **No wide mobile tables:** HTML `<table>` elements must not overflow sideways on `375px`; operational lists must render `< md` compact cards so primary data and actions stay visible without horizontal scrolling.
- **CRUD above-the-fold chrome budget (`<= 280px`):** On mobile list pages, the first data row/card must start at `y <= 280px` (`< 35%` of screen height). Compress mobile headers, move secondary actions (Export/Import CSV) into an overflow `⋮` menu, and pair Search + Filter button (opening a bottom `Drawer`) on one row.
- **Mobile-native sheets & controls:** Use `web/src/components/ui/drawer.tsx` (`vaul` bottom sheet) on `< md` for date pickers, POS cart, variant pickers, and filter panels rather than floating desktop popovers; keep `FormSheet` footers `grid-cols-2` full-width on mobile; keep interactive touch targets `>= 44×44px`; use `font-mono tabular-nums` on currency/counts; ensure logos/SVGs react to `.dark` tokens.

