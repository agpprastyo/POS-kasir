# PNTC: Products, Categories & Stock/Inventory

Covers product/category catalog, CRUD permissions, and atomic oversell prevention.

## Products & Categories

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| PROD-P01 | Positive | List active products & categories | Open `/id/order` as `cashier` or `admin` | Active products and categories render with prices and stock |
| PROD-P02 | Positive | Create/update product & category | `admin` or `manager` submits valid product/category payload | Returns `201`/`200`; item appears in catalog |
| PROD-P03 | Positive | Product list reads Worker response shape | Open `/id/product` and `/id/order` after seeding 4 products; `GET /api/v1/products` returns flat camelCase `data: [...]` | Web adapts the array (client-side search/category filter/pagination); all 4 products render |
| PROD-P04 | Positive | Create product from the UI keeps category and cost price | Open `/id/product`, `Tambah Produk`, fill name, pick a category, price `7000`, cost price `2500`, stock `20`, save | `POST /products` body is `{ name, categoryId, price, costPrice, stock }` (camelCase); D1 row has `category_id` and `cost_price = 2500` |
| PROD-P05 | Positive | Edit product keeps category and cost price | Open `Edit Produk` for that product, change category and cost price, save | Form is preloaded with the saved category and cost price; `PATCH /products/:id` body is camelCase; D1 row updated |
| PROD-N01 | Negative | `cashier` creates/deletes product | `cashier` sends `POST`/`DELETE` to products endpoint | Rejected with `403 Forbidden` |
| PROD-N02 | Negative | Invalid product payload | Negative price or missing required name/category | Rejected with `400 Bad Request` |
| PROD-N03 | Negative | Empty product list | `GET /api/v1/products` returns `data: []` | Page shows the empty state ("Tidak ada produk ditemukan."), no crash |
| PROD-N04 | Negative | Create product without a category in the UI | Fill name and price but select no category | `Simpan Produk` stays disabled (`Silakan pilih kategori`); no `POST /products` request is sent |

## Stock / Inventory (Atomic Oversell Prevention)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| STK-P01 | Positive | Stock decrements on completed order | Checkout 2 units of product with stock `10` | Order succeeds; product stock atomically becomes `8` |
| STK-N01 | Negative | Out-of-stock product in POS UI | Click product with stock `0` (e.g. `Roti Bakar`) | Card is `cursor-not-allowed`; item is not added to cart |
| STK-N02 | Negative | Concurrent checkout exceeds stock | Two concurrent `POST /orders` requests each requesting `2` units when stock is `2` | Exactly one request succeeds; the second fails with `409 Conflict` / `Insufficient stock` (no negative stock). Failed order leaves no `orders`/`order_items`/`stock_history` rows and no stock change (DB trigger aborts the D1 batch when an update lowers `stock` below `0`; restock/cancel on legacy negative rows still passes); verified by Vitest with 6 parallel requests |
