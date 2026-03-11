PRAGMA foreign_keys=OFF;
--> statement-breakpoint
DROP TABLE IF EXISTS `lm_connections`;
--> statement-breakpoint
DROP TABLE IF EXISTS `lm_accounts_cache`;
--> statement-breakpoint
DROP TABLE IF EXISTS `lm_account_extras`;
--> statement-breakpoint
DROP TABLE IF EXISTS `lm_recurring_cache`;
--> statement-breakpoint
DROP TABLE IF EXISTS `lm_categories_cache`;
--> statement-breakpoint
CREATE TABLE `__new_users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_users` (`id`, `name`, `email`, `password_hash`, `created_at`)
SELECT `id`, `name`, `email`, `password_hash`, `created_at`
FROM `users`;
--> statement-breakpoint
DROP TABLE `users`;
--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);
--> statement-breakpoint
CREATE TABLE `__new_savings_buckets` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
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
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_savings_buckets` (
	`id`,
	`user_id`,
	`name`,
	`icon`,
	`color`,
	`target_amount`,
	`current_amount`,
	`monthly_contribution`,
	`target_date`,
	`priority`,
	`status`,
	`created_at`,
	`completed_at`
)
SELECT
	`id`,
	`user_id`,
	`name`,
	`icon`,
	`color`,
	`target_amount`,
	`current_amount`,
	`monthly_contribution`,
	`target_date`,
	`priority`,
	`status`,
	`created_at`,
	`completed_at`
FROM `savings_buckets`;
--> statement-breakpoint
DROP TABLE `savings_buckets`;
--> statement-breakpoint
ALTER TABLE `__new_savings_buckets` RENAME TO `savings_buckets`;
--> statement-breakpoint
DROP TABLE IF EXISTS `simplefin_request_log`;
--> statement-breakpoint
DROP TABLE IF EXISTS `simplefin_connections`;
--> statement-breakpoint
DROP TABLE IF EXISTS `transactions`;
--> statement-breakpoint
DROP TABLE IF EXISTS `recurring_expenses`;
--> statement-breakpoint
DROP TABLE IF EXISTS `subscriptions`;
--> statement-breakpoint
DROP TABLE IF EXISTS `dismissed_patterns`;
--> statement-breakpoint
DROP TABLE IF EXISTS `categorization_rules`;
--> statement-breakpoint
DROP TABLE IF EXISTS `household_split_defaults`;
--> statement-breakpoint
DROP TABLE IF EXISTS `household_invitations`;
--> statement-breakpoint
DROP TABLE IF EXISTS `allocation_rules`;
--> statement-breakpoint
DROP TABLE IF EXISTS `categories`;
--> statement-breakpoint
DROP TABLE IF EXISTS `accounts`;
--> statement-breakpoint
DROP TABLE IF EXISTS `households`;
--> statement-breakpoint
CREATE TABLE `lm_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`api_key_encrypted` text NOT NULL,
	`lm_user_name` text,
	`lm_user_email` text,
	`last_synced_at` text,
	`sync_status` text DEFAULT 'idle' NOT NULL,
	`error_message` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lm_connections_user_unique` ON `lm_connections` (`user_id`);
--> statement-breakpoint
CREATE TABLE `lm_accounts_cache` (
	`lm_account_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`balance` integer NOT NULL,
	`currency` text DEFAULT 'usd' NOT NULL,
	`institution_name` text,
	`credit_limit` integer,
	`is_plaid` integer DEFAULT true NOT NULL,
	`last_updated` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lm_accounts_cache_user_account_unique` ON `lm_accounts_cache` (`user_id`, `lm_account_id`);
--> statement-breakpoint
CREATE TABLE `lm_account_extras` (
	`lm_account_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`interest_rate` real,
	`peak_balance` integer,
	`last_updated` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lm_account_extras_user_account_unique` ON `lm_account_extras` (`user_id`, `lm_account_id`);
--> statement-breakpoint
CREATE TABLE `lm_recurring_cache` (
	`lm_recurring_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`payee` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text DEFAULT 'usd' NOT NULL,
	`cadence` text NOT NULL,
	`next_date` text,
	`category_id` integer,
	`last_updated` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lm_recurring_cache_user_recurring_unique` ON `lm_recurring_cache` (`user_id`, `lm_recurring_id`);
--> statement-breakpoint
CREATE TABLE `lm_categories_cache` (
	`lm_category_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`is_income` integer DEFAULT false NOT NULL,
	`is_group` integer DEFAULT false NOT NULL,
	`group_id` integer,
	`last_updated` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lm_categories_cache_user_category_unique` ON `lm_categories_cache` (`user_id`, `lm_category_id`);
--> statement-breakpoint
PRAGMA foreign_keys=ON;
