CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`permissions` text DEFAULT '[]' NOT NULL,
	`is_system` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roles_name_unique` ON `roles` (`name`);--> statement-breakpoint
INSERT INTO `roles` (`id`, `name`, `permissions`, `is_system`) VALUES ('role-super-admin', 'super_admin', '["product.write","product.delete","category.write","customer.write","promotion.write","order.cancel","order.refund","report.view","user.view","user.manage","role.manage","settings.manage","activity_log.view","backup.manage"]', true);--> statement-breakpoint
INSERT INTO `roles` (`id`, `name`, `permissions`, `is_system`) VALUES ('role-admin', 'admin', '["product.write","product.delete","category.write","customer.write","promotion.write","order.cancel","order.refund","report.view","user.view","user.manage","settings.manage","activity_log.view"]', true);--> statement-breakpoint
INSERT INTO `roles` (`id`, `name`, `permissions`, `is_system`) VALUES ('role-manager', 'manager', '["product.write","category.write","customer.write","promotion.write","order.cancel","order.refund","report.view","user.view"]', true);--> statement-breakpoint
INSERT INTO `roles` (`id`, `name`, `permissions`, `is_system`) VALUES ('role-cashier', 'cashier', '[]', true);--> statement-breakpoint
ALTER TABLE `user` ADD `role_id` text DEFAULT 'role-cashier' NOT NULL REFERENCES roles(id);--> statement-breakpoint
UPDATE `user` SET `role_id` = CASE `role` WHEN 'admin' THEN 'role-super-admin' WHEN 'manager' THEN 'role-manager' ELSE 'role-cashier' END;--> statement-breakpoint
UPDATE `user` SET `role` = 'super_admin' WHERE `role` = 'admin';
