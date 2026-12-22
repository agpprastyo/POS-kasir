CREATE TABLE `workspace_members` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_workspace_members_ws_user` ON `workspace_members` (`workspace_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `idx_workspace_members_user_id` ON `workspace_members` (`user_id`);--> statement-breakpoint
ALTER TABLE `session` ADD `active_workspace_id` text;--> statement-breakpoint
ALTER TABLE `workspaces` ADD `slug` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_workspaces_slug` ON `workspaces` (`slug`);--> statement-breakpoint
UPDATE `workspaces` SET `slug` = `id` WHERE `slug` = '';--> statement-breakpoint
INSERT INTO `workspace_members` (`workspace_id`, `user_id`, `role_id`) SELECT 'default', `id`, `role_id` FROM `user`;--> statement-breakpoint
-- Hidden by design (PR review point): keeps the `default` membership in step with user.role_id for writers that know nothing about workspaces (create-admin.mjs, sign-up bootstrap, raw SQL, embedders). Only roles of the default workspace sync; D1 `meta.changes` counts trigger writes.
CREATE TRIGGER IF NOT EXISTS `trg_user_default_member_insert` AFTER INSERT ON `user` WHEN COALESCE((SELECT `workspace_id` FROM `roles` WHERE `id` = NEW.`role_id`), 'default') = 'default' BEGIN INSERT OR IGNORE INTO `workspace_members` (`workspace_id`, `user_id`, `role_id`) VALUES ('default', NEW.`id`, NEW.`role_id`); END;--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS `trg_user_default_member_role` AFTER UPDATE OF `role_id` ON `user` WHEN COALESCE((SELECT `workspace_id` FROM `roles` WHERE `id` = NEW.`role_id`), 'default') = 'default' BEGIN UPDATE `workspace_members` SET `role_id` = NEW.`role_id` WHERE `workspace_id` = 'default' AND `user_id` = NEW.`id`; END;--> statement-breakpoint
-- The column default '' only exists because ADD COLUMN NOT NULL needs one; new workspaces must name their slug.
CREATE TRIGGER IF NOT EXISTS `trg_workspaces_slug_required` BEFORE INSERT ON `workspaces` WHEN NEW.`slug` = '' BEGIN SELECT RAISE(ABORT, 'workspaces.slug is required'); END;
