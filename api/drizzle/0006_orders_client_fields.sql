ALTER TABLE `orders` ADD `client_created_at` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `client_order_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_orders_client_order_id` ON `orders` (`client_order_id`) WHERE client_order_id IS NOT NULL;