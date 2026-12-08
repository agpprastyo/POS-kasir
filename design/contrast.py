"""WCAG contrast check for design/tokens.css. Run: python3 design/contrast.py
Prints the markdown table used in docs/design-system.md; exits 1 on any failure."""
import re
import sys
from pathlib import Path

css = (Path(__file__).parent / "tokens.css").read_text()


def block(selector):
    m = re.search(r"(?m)^" + re.escape(selector) + r" \{(.*?)^\}", css, re.S)
    return dict(re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6});", m.group(1)))


light = block(":root")
dark = {**light, **block(".dark")}


# shadcn variables of web/src/styles.css: `--name: var(--token)` in :root, plus the `--color-accent*` overrides
web = (Path(__file__).parent.parent / "web/src/styles.css").read_text()
root = re.search(r"(?m)^:root \{(.*?)^\}", web, re.S).group(1)
shadcn = dict(re.findall(r"--([\w-]+):\s*var\(--([\w-]+)\);", root))
shadcn.update(re.findall(r"--color-(accent(?:-foreground)?):\s*var\(--([\w-]+)\);", web))

def lum(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a, b):
    hi, lo = sorted((lum(a), lum(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


T, U = 4.5, 3.0  # text, ring/UI minimum
S = 1.1  # region separation: project rule, not a WCAG requirement
PAIRS = []
for bg in ("paper", "panel", "raised", "pressed"):
    PAIRS += [("ink", bg, T), ("ink-2", bg, T)]
for bg in ("paper", "panel"):
    PAIRS += [(s, bg, T) for s in ("success", "warning", "danger")] + [("ring", bg, U)]
PAIRS += [("on-inverse", "inverse", T), ("on-inverse", "inverse-hover", T), ("inverse", "paper", U)]
PAIRS += [("on-accent", "accent", T), ("on-accent", "accent-hover", T), ("accent", "paper", U)]
PAIRS += [("accent", "raised", U)]  # big KPI number (>= 24px) and chart main series on cards
for fg in ("on-band", "on-band-strong", "on-band-soft", "on-band-2", "on-band-3"):
    PAIRS += [(fg, "band", T), (fg, "band-code", T)]
for fg in ("on-band", "on-band-strong", "on-band-soft", "on-band-2"):
    PAIRS += [(fg, "band-raised", T), (fg, "band-hover", T)]
PAIRS += [("accent", "band", U), ("accent", "band-raised", U)]
PAIRS += [("band", "paper", S), ("band-raised", "band", S), ("band-edge", "paper", 2.0)]
# band-code is delimited by a band-line border, not by fill
# decorative only (text labels identify the control): hairline, band-line, band-line-2
PAIRS += [("control", bg, U) for bg in ("paper", "panel", "raised")]
PAIRS += [("receipt-ink", "receipt", T), ("receipt-ink-2", "receipt", T)]

# border-to-surface and surface-to-surface separation (issue #107). Light adjacent surfaces only
# guard against regression (SA_LIGHT): paper/panel are warm neutrals and white cards on paper already read.
B, SA, SA_LIGHT = 1.7, 1.25, 1.05
BORDERS = [("hairline", bg, B) for bg in ("paper", "panel", "raised")]
STEPS = [("panel", "paper"), ("raised", "panel")]

# shadcn pairs, resolved through `shadcn` (web bridge). Names are shadcn variables, not tokens.
SH = []
for fg, bg in (("foreground", "background"), ("card-foreground", "card"), ("popover-foreground", "popover"),
               ("secondary-foreground", "secondary"), ("muted-foreground", "muted"), ("muted-foreground", "background"),
               ("muted-foreground", "card"), ("accent-foreground", "accent"), ("primary-foreground", "primary"),
               ("destructive-foreground", "destructive"), ("sidebar-foreground", "sidebar"),
               ("sidebar-primary-foreground", "sidebar-primary"), ("sidebar-accent-foreground", "sidebar-accent")):
    SH.append((fg, bg, T))
for bg in ("background", "card", "muted", "sidebar"):
    SH.append(("destructive", bg, T))  # destructive text/icon
# focus ring, control border. Solid `ring-ring` (#106) sits on the page, a card, a popover (navigation-menu
# viewport) or the `bg-muted` hover/focus fill (navigation-menu trigger/link, scroll-area)
for bg in ("background", "card", "muted", "popover"):
    SH += [("ring", bg, U), ("input", bg, U)]
SH += [("sidebar-ring", "sidebar", U), ("primary", "background", U)]
# chart series: accent, ink-2, control are data marks (>= 3:1); chart-4 (hairline) is the faint last series, separated like a border
SH += [(f"chart-{i}", bg, U) for i in range(1, 4) for bg in ("background", "card")]
SH += [("chart-4", bg, B) for bg in ("background", "card")]


def pick(tok, name):
    return tok[shadcn.get(name, name)]

fail = False
print("| Mode | Foreground | Background | FG | BG | Ratio | Min | Pass |")
print("|---|---|---|---|---|---|---|---|")
for mode, tok in (("light", light), ("dark", dark)):
    for fg, bg, mn in PAIRS:
        r = ratio(tok[fg], tok[bg])
        ok = r >= mn
        fail |= not ok
        print(f"| {mode} | `{fg}` | `{bg}` | {tok[fg]} | {tok[bg]} | {r:.2f} | {mn:g} | {'yes' if ok else 'NO'} |")
for mode, tok in (("light", light), ("dark", dark)):
    for fg, bg, mn in BORDERS + [(a, b, SA if mode == "dark" else SA_LIGHT) for a, b in STEPS]:
        r = ratio(tok[fg], tok[bg])
        ok = r >= mn
        fail |= not ok
        print(f"| {mode} | `{fg}` | `{bg}` | {tok[fg]} | {tok[bg]} | {r:.2f} | {mn:g} | {'yes' if ok else 'NO'} |")
for mode, tok in (("light", light), ("dark", dark)):
    for fg, bg, mn in SH:
        a, b = pick(tok, fg), pick(tok, bg)
        r = ratio(a, b)
        ok = r >= mn
        fail |= not ok
        print(f"| {mode} | shadcn `{fg}` | `{bg}` | {a} | {b} | {r:.2f} | {mn:g} | {'yes' if ok else 'NO'} |")
sys.exit(1 if fail else 0)
