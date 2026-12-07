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
for fg in ("on-band", "on-band-strong", "on-band-soft", "on-band-2", "on-band-3"):
    PAIRS += [(fg, "band", T), (fg, "band-code", T)]
for fg in ("on-band", "on-band-strong", "on-band-soft", "on-band-2"):
    PAIRS += [(fg, "band-raised", T), (fg, "band-hover", T)]
PAIRS += [("accent", "band", U), ("accent", "band-raised", U)]
PAIRS += [("band", "paper", S), ("band-raised", "band", S), ("band-edge", "paper", 2.0)]
# band-code is delimited by a band-line border, not by fill
# decorative only (text labels identify the control): hairline, band-line, band-line-2
PAIRS += [("receipt-ink", "receipt", T), ("receipt-ink-2", "receipt", T)]

fail = False
print("| Mode | Foreground | Background | FG | BG | Ratio | Min | Pass |")
print("|---|---|---|---|---|---|---|---|")
for mode, tok in (("light", light), ("dark", dark)):
    for fg, bg, mn in PAIRS:
        r = ratio(tok[fg], tok[bg])
        ok = r >= mn
        fail |= not ok
        print(f"| {mode} | `{fg}` | `{bg}` | {tok[fg]} | {tok[bg]} | {r:.2f} | {mn:g} | {'yes' if ok else 'NO'} |")
sys.exit(1 if fail else 0)
