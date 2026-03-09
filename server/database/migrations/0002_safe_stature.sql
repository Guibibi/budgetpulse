CREATE TABLE `simplefin_request_log` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`account_id` text,
	`requested_at` text NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `simplefin_connections`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `simplefin_request_log_connection_endpoint_requested_at_idx`
ON `simplefin_request_log` (`connection_id`, `endpoint`, `requested_at`);
--> statement-breakpoint
CREATE INDEX `simplefin_request_log_connection_endpoint_account_requested_at_idx`
ON `simplefin_request_log` (`connection_id`, `endpoint`, `account_id`, `requested_at`);
