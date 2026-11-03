ALTER TABLE `source_cache` ADD `checked_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `source_cache` ADD `last_error` text;--> statement-breakpoint
CREATE INDEX `bookmarks_user_created` ON `bookmarks` (`user_id`,`created_at`);