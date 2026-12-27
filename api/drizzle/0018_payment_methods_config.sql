ALTER TABLE `payment_methods` ADD `type` text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE `payment_methods` ADD `config` text;--> statement-breakpoint
ALTER TABLE `payment_methods` ADD `sort_order` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `payment_methods` SET `type` = 'cash' WHERE lower(trim(`name`)) = 'tunai';--> statement-breakpoint
UPDATE `payment_methods` SET `type` = 'qris' WHERE lower(trim(`name`)) = 'qris';