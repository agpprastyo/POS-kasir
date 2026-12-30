ALTER TABLE `product_options` ADD `group_name` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE `product_options` ADD `is_required` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `product_options` ADD `max_select` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `product_options` ADD `stock` integer;