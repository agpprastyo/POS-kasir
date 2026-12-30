ALTER TABLE `promotions` ADD `target_product_ids` text;--> statement-breakpoint
ALTER TABLE `promotions` ADD `target_category_ids` text;--> statement-breakpoint
ALTER TABLE `promotions` ADD `buy_product_id` text;--> statement-breakpoint
ALTER TABLE `promotions` ADD `buy_quantity` integer;--> statement-breakpoint
ALTER TABLE `promotions` ADD `free_product_id` text;--> statement-breakpoint
ALTER TABLE `promotions` ADD `free_quantity` integer;--> statement-breakpoint
ALTER TABLE `promotions` ADD `days_of_week` text;--> statement-breakpoint
ALTER TABLE `promotions` ADD `start_time` text;--> statement-breakpoint
ALTER TABLE `promotions` ADD `end_time` text;--> statement-breakpoint
ALTER TABLE `promotions` ADD `usage_limit` integer;--> statement-breakpoint
ALTER TABLE `promotions` ADD `used_count` integer DEFAULT 0 NOT NULL;