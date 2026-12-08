# PNTC: Responsive (web + landing)

Guardrail for #124. Automated by `web/tests/e2e/responsive.spec.ts` (mock API, light + dark, 375 / 768 / 1024 / 1440 px).

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| RSP-P01 | Positive | No horizontal overflow on main screens | Open login, dashboard, order, product, promotions, customers, users, transactions, reports, settings, activity-logs, account at each width, with long names | `documentElement.scrollWidth <= innerWidth`; `<main>` does not clip sideways (`scrollWidth <= clientWidth`) |
| RSP-P02 | Positive | Wide tables scroll inside their container | Open transactions / reports at 375 px | Table scrolls horizontally in its own wrapper; page does not |
| RSP-P03 | Positive | Tabs overflow | Open reports (8 tabs) or settings at 375 px | Tab list scrolls inside its container; page does not overflow |
| RSP-P04 | Positive | Tablet cart | Open `/id/order` at 768 px | Cart opens from the floating button (sheet); side cart shows only from 1024 px so the product grid is not squeezed |
| RSP-P05 | Positive | 44px tap targets | Buttons, inputs, selects, tabs, menu items, landing top bar and footer links | Height >= 44px (e.g. `Semua Kategori` filter on `/id/product`) |
| RSP-N01 | Negative | Long names / emails / descriptions | Seed 60-char product, customer, user, promo names | Text truncates or wraps; no sideways scroll |
