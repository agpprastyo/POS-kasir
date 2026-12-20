-- #526: nullable barcode/sku on products, unique per non-null value (SQLite allows many NULLs).
-- Additive: no rebuild, existing rows get NULL. Soft-deleted rows keep their code, so it stays reserved.
-- Rollback (manual, nothing else depends on it): DROP INDEX `uq_products_barcode`; DROP INDEX `uq_products_sku`;
--   ALTER TABLE `products` DROP COLUMN `barcode`; ALTER TABLE `products` DROP COLUMN `sku`;
ALTER TABLE `products` ADD `barcode` text;--> statement-breakpoint
ALTER TABLE `products` ADD `sku` text;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_products_barcode` ON `products` (`barcode`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_products_sku` ON `products` (`sku`);