ALTER TABLE `transactions` ADD `note` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `is_verified` integer DEFAULT false NOT NULL;