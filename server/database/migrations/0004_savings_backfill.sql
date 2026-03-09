CREATE TABLE IF NOT EXISTS `savings_buckets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`household_id` text,
	`name` text NOT NULL,
	`icon` text,
	`color` text,
	`target_amount` integer NOT NULL,
	`current_amount` integer DEFAULT 0 NOT NULL,
	`monthly_contribution` integer DEFAULT 0 NOT NULL,
	`target_date` text,
	`priority` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `savings_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`bucket_id` text NOT NULL,
	`amount` integer NOT NULL,
	`note` text,
	`date` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`bucket_id`) REFERENCES `savings_buckets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `allocation_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`bucket_id` text NOT NULL,
	`trigger` text NOT NULL,
	`amount` integer NOT NULL,
	`percentage` real,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`bucket_id`) REFERENCES `savings_buckets`(`id`) ON UPDATE no action ON DELETE no action
);
