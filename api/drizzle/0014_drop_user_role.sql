-- ci:allow-destructive drops legacy user.role (#357); the role now lives only in user.role_id -> roles.name. Backfill below keeps every user on an existing role first.
-- Safety net: role_id is NOT NULL but has no FK (see 0007). A row pointing at a missing role would lose access once `role` is gone, so map it from the legacy name before dropping.
-- An orphan with legacy role super_admin is mapped to super_admin from its text on purpose (same as 0007); unknown names fall back to cashier.
-- Fires trg_user_default_member_role (0012), which keeps the default workspace membership in step; no other trigger or index reads `role`.
UPDATE `user` SET `role_id` = CASE `role` WHEN 'super_admin' THEN 'role-super-admin' WHEN 'admin' THEN 'role-admin' WHEN 'manager' THEN 'role-manager' ELSE 'role-cashier' END WHERE `role_id` NOT IN (SELECT `id` FROM `roles`);--> statement-breakpoint
ALTER TABLE `user` DROP COLUMN `role`;
