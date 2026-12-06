CREATE INDEX IF NOT EXISTS `idx_order_item_options_order_item_id` ON `order_item_options` (`order_item_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_order_items_order_id` ON `order_items` (`order_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_orders_status_created_at` ON `orders` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_products_deleted_at` ON `product_options` (`deleted_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_products_deleted_at` ON `products` (`deleted_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_products_deleted_at` ON `promotions` (`deleted_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_shifts_user_status` ON `shifts` (`user_id`,`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_stock_history_product_id` ON `stock_history` (`product_id`);