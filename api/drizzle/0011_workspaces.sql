-- ci:allow-destructive DROP TABLE only rebuilds `idempotency_keys` and `settings` to widen their primary key with workspace_id; every row is copied first with workspace_id = 'default'.
-- ci:fk-safe `idempotency_keys` and `settings` have no foreign keys and nothing references them, so DROP TABLE + RENAME is safe with foreign_keys ON.
-- #539: workspaces table (seeded `default`), workspace_id on the 17 domain tables, composite unique indexes.
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
INSERT INTO `workspaces` (`id`, `name`) VALUES ('default', 'Default');--> statement-breakpoint
DROP INDEX `cancellation_reasons_reason_unique`;--> statement-breakpoint
ALTER TABLE `cancellation_reasons` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_cancellation_reasons_workspace_reason` ON `cancellation_reasons` (`workspace_id`,`reason`);--> statement-breakpoint
DROP INDEX `categories_name_unique`;--> statement-breakpoint
ALTER TABLE `categories` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_categories_workspace_name` ON `categories` (`workspace_id`,`name`);--> statement-breakpoint
DROP INDEX `customers_phone_unique`;--> statement-breakpoint
ALTER TABLE `customers` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_customers_workspace_phone` ON `customers` (`workspace_id`,`phone`);--> statement-breakpoint
CREATE TABLE `__new_idempotency_keys` (
	`workspace_id` text DEFAULT 'default' NOT NULL,
	`user_id` text NOT NULL,
	`route` text NOT NULL,
	`key` text NOT NULL,
	`status` text NOT NULL,
	`response_status` integer,
	`response_body` text,
	`created_at` integer NOT NULL,
	`claim_token` text,
	`request_hash` text,
	PRIMARY KEY(`workspace_id`, `user_id`, `route`, `key`)
);
--> statement-breakpoint
INSERT INTO `__new_idempotency_keys`("workspace_id", "user_id", "route", "key", "status", "response_status", "response_body", "created_at", "claim_token", "request_hash") SELECT 'default', "user_id", "route", "key", "status", "response_status", "response_body", "created_at", "claim_token", "request_hash" FROM `idempotency_keys`;--> statement-breakpoint
DROP TABLE `idempotency_keys`;--> statement-breakpoint
ALTER TABLE `__new_idempotency_keys` RENAME TO `idempotency_keys`;--> statement-breakpoint
CREATE INDEX `idx_idempotency_keys_ws_created_at` ON `idempotency_keys` (`created_at`);--> statement-breakpoint
DROP INDEX `orders_order_number_unique`;--> statement-breakpoint
DROP INDEX `uq_orders_client_order_id`;--> statement-breakpoint
ALTER TABLE `orders` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_orders_workspace_order_number` ON `orders` (`workspace_id`,`order_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_orders_ws_client_order_id` ON `orders` (`workspace_id`,`client_order_id`) WHERE client_order_id IS NOT NULL;--> statement-breakpoint
DROP INDEX `payment_methods_name_unique`;--> statement-breakpoint
ALTER TABLE `payment_methods` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_payment_methods_workspace_name` ON `payment_methods` (`workspace_id`,`name`);--> statement-breakpoint
DROP INDEX `uq_products_barcode`;--> statement-breakpoint
DROP INDEX `uq_products_sku`;--> statement-breakpoint
ALTER TABLE `products` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_products_ws_barcode` ON `products` (`workspace_id`,`barcode`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_products_ws_sku` ON `products` (`workspace_id`,`sku`);--> statement-breakpoint
DROP INDEX `roles_name_unique`;--> statement-breakpoint
ALTER TABLE `roles` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_roles_workspace_name` ON `roles` (`workspace_id`,`name`);--> statement-breakpoint
DROP INDEX `uq_shifts_one_open_per_user`;--> statement-breakpoint
ALTER TABLE `shifts` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_shifts_ws_one_open_per_user` ON `shifts` (`workspace_id`,`user_id`) WHERE status = 'open';--> statement-breakpoint
CREATE TABLE `__new_settings` (
	`workspace_id` text DEFAULT 'default' NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	PRIMARY KEY(`workspace_id`, `key`)
);
--> statement-breakpoint
INSERT INTO `__new_settings`("workspace_id", "key", "value", "updated_at") SELECT 'default', "key", "value", "updated_at" FROM `settings`;--> statement-breakpoint
DROP TABLE `settings`;--> statement-breakpoint
ALTER TABLE `__new_settings` RENAME TO `settings`;--> statement-breakpoint
ALTER TABLE `activity_logs` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE `cash_transactions` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE `order_item_options` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE `order_items` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE `product_options` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE `promotions` ADD `workspace_id` text DEFAULT 'default' NOT NULL;--> statement-breakpoint
ALTER TABLE `stock_history` ADD `workspace_id` text DEFAULT 'default' NOT NULL;