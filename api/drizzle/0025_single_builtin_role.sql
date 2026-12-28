-- Keep only `super_admin` as the single built-in (system) role.
-- Unmark legacy default roles (`admin`, `manager`, `cashier`) as system roles,
-- and remove any that are not currently referenced by users or workspace_members.
-- ci:allow-destructive only removes unused legacy default roles (admin/manager/cashier)
UPDATE `roles` SET `is_system` = 0 WHERE `id` IN ('role-admin', 'role-manager', 'role-cashier');--> statement-breakpoint
DELETE FROM `roles`
WHERE `id` IN ('role-admin', 'role-manager', 'role-cashier')
	AND `id` NOT IN (SELECT `role_id` FROM `user`)
	AND `id` NOT IN (SELECT `role_id` FROM `workspace_members`);