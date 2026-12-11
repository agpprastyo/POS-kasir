# PNTC: Shifts, Cron & Reports

Covers shift lifecycle, scheduled cron jobs, and sales/revenue reporting.

## Shifts & Cron

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| SHF-P01 | Positive | Open and close shift | Cashier opens shift with starting cash, processes orders, closes shift | `POST /shifts/end` stores `expected_cash` = starting cash + net total of paid orders on that shift paid by cash (payment method id `1`, seeded `Tunai`) + cash-in - cash-out from `cash_transactions`; non-cash, unpaid, no-method and other-shift orders are not counted; `/reports/shift-summary` shows `cashDifference` = ending - expected (#162) |
| SHF-P02 | Positive | Scheduled cron job execution | Trigger/wait for scheduled cron (e.g. expired pending order cleanup) | Stale pending orders are expired/cleaned up without errors |
| SHF-P03 | Positive | Shift start/end cash is stored | Cashier opens shift with `startingCash` 100000 (web: `POST /shifts/start {startingCash}`), one cash sale 7000, closes with `endingCash` 107000 (`POST /shifts/end {endingCash}`) | Shift keeps `startingCash` 100000 and `endingCash` 107000; `expectedCash` 107000, `cashDifference` 0; the close summary shows both values. Body schemas `shiftStart` / `shiftEnd` in `shared/src/shifts.ts`; no `password` field (#285): the login session authorises, a body with `password` is rejected 400 (`.strict()`) |
| SHF-P04 | Positive | Close summary formats currency | Cashier closes shift (starting 100000, ending 107000) | Summary dialog shows `Rp 100.000`, `Rp 107.000` and the difference in the same id-ID rupiah format as the rest of the app, not raw numbers (#272) |
| SHF-N01 | Negative | Open second active shift | Cashier attempts to open a new shift while one is already open | Rejected with `409 Conflict` / `400 Bad Request` |

## Reports

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| RPT-P01 | Positive | View sales & revenue report | `admin` or `manager` requests report for valid date range | Returns `200 OK` with accurate totals matching paid orders |
| RPT-P02 | Positive | Dashboard reads Worker summary | `admin` opens `/id` after one paid order; `GET /reports/dashboard-summary` returns `{totalOrders, totalRevenue, lowStockCount}` | Total Pendapatan / Total Pesanan / Total Produk show real values; sales chart is grouped per day from `/reports/sales` |
| SHF-N02 | Negative | Snake_case or malformed shift body | `POST /shifts/start {start_cash}` or `POST /shifts/end {actual_cash_end}`; non-integer or negative cash; `{startingCash, password}` | Rejected with `400 Bad Request`, nothing stored; the e2e mock mirrors this so a web regression fails `shifts.spec.ts` (#261) |
| RPT-P03 | Positive | Web sends camelCase date params | `admin` opens `/id` then `/id/reports` | Every `/reports/*` request carries `startDate`/`endDate` (not `start_date`/`end_date`); data shown, no error toast; Playwright `reports.spec.ts` (#202) |
| RPT-P04 | Positive | Reports default to today | `admin` opens `/id/reports` (browser in Asia/Jakarta, 03:00 local = previous day in UTC) | Every ranged `/reports/*` request carries `startDate` = `endDate` = today in Asia/Jakarta; the date picker still offers the 30-day quick preset (`startDate` = today - 29 days); Playwright `reports.spec.ts` (#227). The dashboard home default (30 days) is unchanged |
| RPT-N01 | Negative | `cashier` accesses reports | `cashier` navigates to `/id/reports` or calls report API | UI menu hidden; API returns `403 Forbidden` |
| RPT-N02 | Negative | Invalid date range | `startDate > endDate` | Rejected with `400 Bad Request` |
| RPT-N05 | Negative | Report request without `startDate`/`endDate` (or snake_case `start_date`/`end_date`) | Call any date-ranged `/reports/*` endpoint without camelCase params | Rejected with `400 Bad Request`; the e2e mock mirrors this so a web regression fails `reports.spec.ts` (#202) |
| RPT-N03 | Negative | Report endpoint missing in Worker | A report endpoint the Worker does not serve returns `404` (none left after #103: all report endpoints below exist) | Widget shows its empty state; no error toast or crash. `/reports/products`, `/reports/payment-methods`, `/reports/cashier-performance`, `/reports/cancellations`, `/reports/profit-summary`, `/reports/profit-products`, `/reports/promotions` and `/reports/shift-summary` are implemented (`?startDate&endDate`, Asia/Jakarta days, paid orders only (cancellations: cancelled orders only, by order `created_at`); `400` on invalid range, `403` for `cashier`). Profit = revenue minus cost; cost from `order_items.cost_price_at_sale` (snapshot at sale, items with cost `0` count as zero cost); `/reports/profit-summary` returns range totals plus `series`: one row per Asia/Jakarta day in the range (`date`, `orderCount`, `totalRevenue`, `totalCogs`, `grossProfit`; empty days are `0`, series sums equal the totals); the web adapter `toProfitSummary` maps the series, so the chart shows one bar per day (#159). `/reports/promotions`: usage count and summed order `discount_amount` per `applied_promotion_id` (paid orders with a promo only). `/reports/shift-summary`: shifts whose `start_time` falls in the range, with paid sales per shift (shift-less orders are not listed); `cashDifference` = ending - expected cash, `null` while `expected_cash` is unset (open shifts); see #103 |
| RPT-N04 | Negative | Product list fails (non-404) on dashboard | `GET /products` returns `500` while opening `/id` | Query errors (no silent `0`); only `404` shows `-` for Total Produk |
