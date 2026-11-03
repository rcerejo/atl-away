CREATE TABLE `source_cache` (
	`key` text PRIMARY KEY NOT NULL,
	`payload` text DEFAULT '[]' NOT NULL,
	`expires_at` integer DEFAULT 0 NOT NULL,
	`fetch_after` integer DEFAULT 0 NOT NULL
);
