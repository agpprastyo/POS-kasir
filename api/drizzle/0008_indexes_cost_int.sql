-- ci:allow-destructive DROP COLUMN only removes the old real cost columns after their values are copied (rounded) into integer columns in this same file; ADD/UPDATE/DROP/RENAME avoids a products/order_items table rebuild, which fails with foreign_keys ON on D1 (see 0007 and #394).
-- #359: 0001 created `idx_products_deleted_at` three times with IF NOT EXISTS, so
-- the first statement won and the index lives on `product_options`; `products`
-- and `promotions` never got one. Drop the misplaced index, then create one
-- uniquely named index per table (IF NOT EXISTS: safe on fresh and existing DBs).
DROP INDEX IF EXISTS `idx_products_deleted_at`;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_products_deleted_at` ON `products` (`deleted_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_product_options_deleted_at` ON `product_options` (`deleted_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_promotions_deleted_at` ON `promotions` (`deleted_at`);--> statement-breakpoint
-- #360: indexes for foreign keys and high-growth tables.
CREATE INDEX IF NOT EXISTS `idx_orders_shift_id` ON `orders` (`shift_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_cash_transactions_shift_id` ON `cash_transactions` (`shift_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_product_options_product_id` ON `product_options` (`product_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_activity_logs_entity` ON `activity_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_activity_logs_created_at` ON `activity_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_session_user_id` ON `session` (`user_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_account_user_id` ON `account` (`user_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_idempotency_keys_created_at` ON `idempotency_keys` (`created_at`);--> statement-breakpoint
-- #361: cost_price / cost_price_at_sale real -> integer (IDR, no fractions).
-- ROUND is half away from zero. No index, FK, trigger or view references the old columns.
ALTER TABLE `products` ADD `cost_price_int` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `products` SET `cost_price_int` = CAST(ROUND(`cost_price`) AS integer);--> statement-breakpoint
ALTER TABLE `products` DROP COLUMN `cost_price`;--> statement-breakpoint
ALTER TABLE `products` RENAME COLUMN `cost_price_int` TO `cost_price`;--> statement-breakpoint
ALTER TABLE `order_items` ADD `cost_price_at_sale_int` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `order_items` SET `cost_price_at_sale_int` = CAST(ROUND(`cost_price_at_sale`) AS integer);--> statement-breakpoint
ALTER TABLE `order_items` DROP COLUMN `cost_price_at_sale`;--> statement-breakpoint
ALTER TABLE `order_items` RENAME COLUMN `cost_price_at_sale_int` TO `cost_price_at_sale`;
