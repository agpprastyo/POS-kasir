-- Custom RBAC (#129): roles table + users.role_id.
-- ⚠️ Permission arrays below mirror `builtinRolePermissions` in shared/src/rbac.ts;
-- keep both in sync (rbac.test.ts asserts the seeded presets).
-- `role_id` is added WITHOUT a REFERENCES clause: SQLite rejects
-- ADD COLUMN ... REFERENCES with a non-NULL default while foreign_keys is ON
-- (always on D1 remote, and the pragma cannot be turned off inside a
-- migration), and rebuilding the referenced `user` parent table is likewise
-- impossible with FK locked on. Role existence is enforced in the app
-- (resolveRole on user create/update, in-use check on role delete).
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
INSERT INTO `roles` (`id`, `name`, `permissions`, `is_system`) VALUES ('role-super-admin', 'super_admin', '["product.write","product.delete","category.write","customer.write","promotion.write","order.cancel","order.refund","report.view","user.view","user.manage","role.manage","settings.manage","activity_log.view"]', true);--> statement-breakpoint
INSERT INTO `roles` (`id`, `name`, `permissions`, `is_system`) VALUES ('role-admin', 'admin', '["product.write","product.delete","category.write","customer.write","promotion.write","order.cancel","order.refund","report.view","user.view","user.manage","settings.manage","activity_log.view"]', true);--> statement-breakpoint
INSERT INTO `roles` (`id`, `name`, `permissions`, `is_system`) VALUES ('role-manager', 'manager', '["product.write","category.write","customer.write","promotion.write","order.cancel","order.refund","report.view","user.view"]', true);--> statement-breakpoint
INSERT INTO `roles` (`id`, `name`, `permissions`, `is_system`) VALUES ('role-cashier', 'cashier', '[]', true);--> statement-breakpoint
ALTER TABLE `user` ADD `role_id` text DEFAULT 'role-cashier' NOT NULL;--> statement-breakpoint
-- Legacy role values outside admin/manager/cashier fall back to cashier;
-- the old enum was only enforced by the writers, so prod data is expected clean.
UPDATE `user` SET `role_id` = CASE `role` WHEN 'admin' THEN 'role-super-admin' WHEN 'manager' THEN 'role-manager' ELSE 'role-cashier' END;--> statement-breakpoint
UPDATE `user` SET `role` = 'super_admin' WHERE `role` = 'admin';
