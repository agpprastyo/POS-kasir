CREATE TABLE IF NOT EXISTS `invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text DEFAULT 'default' NOT NULL,
	`email` text NOT NULL,
	`role_id` text NOT NULL,
	`token` text NOT NULL,
	`expires_at` text NOT NULL,
	`accepted_at` text,
	`revoked_at` text,
	`created_by` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `invitations_token_unique` ON `invitations` (`token`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_invitations_workspace_id` ON `invitations` (`workspace_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_invitations_email` ON `invitations` (`email`);
