# PNTC: Responsive (web + landing)

Guardrail for #124 (RSP-P08..P10, N02..N04: #215, `web/tests/e2e/sidebar-resize.spec.ts`). Automated by `web/tests/e2e/responsive.spec.ts` (mock API, light + dark, 375 / 768 / 1024 / 1440 px).

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| RSP-P01 | Positive | No horizontal overflow on main screens | Open login, dashboard, order, product, promotions, customers, users, transactions, reports, settings, activity-logs, account at each width, with long names | `documentElement.scrollWidth <= innerWidth`; `<main>` does not clip sideways (`scrollWidth <= clientWidth`) |
| RSP-P02 | Positive | Wide tables scroll inside their container | Open transactions / reports at 375 px | Table scrolls horizontally in its own wrapper; page does not |
| RSP-P03 | Positive | Tabs overflow | Open reports (8 tabs) or settings at 375 px | Tab list scrolls inside its container; page does not overflow |
| RSP-P04 | Positive | Tablet cart | Open `/id/order` at 768 px | Cart opens from the floating button (sheet); side cart shows only from 1024 px so the product grid is not squeezed |
| RSP-P05 | Positive | 44px tap targets | Buttons, inputs, selects, tabs, menu items, landing top bar and footer links | Height >= 44px (e.g. `Semua Kategori` filter on `/id/product`) |
| RSP-P06 | Positive | No clipped content on dashboard pages (#216) | Open dashboard, product, promotions, users, customers, transactions, reports, activity-logs, settings, account at 375 / 768 / 1024 / 1440 px (`overflow.spec.ts`) | No element has `scrollWidth > clientWidth`, except `overflow-x: auto/scroll` containers, ellipsis-truncated text and `sr-only` |
| RSP-P07 | Positive | Order ID badge fits its text (#216) | Open `/id/transactions` with order `ORD-63BEF292` at 375 and 1440 px | Badge width follows the text (112px); text is not clipped |
| RSP-N01 | Negative | Long names / emails / descriptions | Seed 60-char product, customer, user, promo names | Text truncates or wraps; no sideways scroll |
| RSP-P09 | Positive | Resize sidebar by drag (#215) | At 1440 px drag the handle on the sidebar right edge to x=340; reload | Sidebar is 340 px, `localStorage["sidebar-width"]="340"`, same width after reload; default stays 280 (lg) / 220 (md) |
| RSP-P10 | Positive | Resize sidebar by keyboard | Focus the `separator` (`aria-orientation=vertical`, `aria-valuenow/min/max`), press ArrowRight / ArrowLeft / Home / End | Width +/-16 px per arrow, Home = 200, End = 400; `aria-valuenow` follows |
| RSP-P08 | Positive | Collapsed sidebar | Press End (400 px), toggle sidebar | Sidebar 80 px with no handle; expanding restores 400 px; no horizontal overflow at 768 / 1024 / 1440 with 400 px |
| RSP-N02 | Negative | Width outside 200-400 | Drag to x=50 and x=900; seed `localStorage["sidebar-width"]="9999"` | Width clamps to 200 / 400 / 400 |
| RSP-N03 | Negative | Garbage stored width | Seed `localStorage["sidebar-width"]="abc"` and reload | Value ignored, default width (280 at lg) |
| RSP-N04 | Negative | Below md | Open `/id` at 375 px | No resize handle (desktop sidebar is hidden, mobile nav is used) |
