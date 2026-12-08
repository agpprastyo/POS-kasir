ALTER TABLE `idempotency_keys` ADD `claim_token` text;--> statement-breakpoint
ALTER TABLE `idempotency_keys` ADD `request_hash` text;