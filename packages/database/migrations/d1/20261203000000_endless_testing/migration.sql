CREATE TABLE IF NOT EXISTS `domains` (
	`id` text PRIMARY KEY NOT NULL,
	`host` text NOT NULL UNIQUE,
	`name` text,
	`kill_switch_active` integer DEFAULT 0 NOT NULL,
	`kill_switch_activated_at` integer,
	`kill_switch_activated_by` text,
	`next_run_seq` integer DEFAULT 1 NOT NULL,
	`owner_id` text,
	`api_key_hash` text,
	`api_key_prefix` text,
	`created_at` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `test_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`domain_id` text NOT NULL,
	`url` text NOT NULL,
	`name` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`run_short_code` text NOT NULL,
	`seq` integer NOT NULL,
	`human_id` text NOT NULL UNIQUE,
	`next_test_seq` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `test_runs_domain_idx` ON `test_runs` (`domain_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `tests` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`name` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`hypothesis` text,
	`traffic_percent` integer DEFAULT 100 NOT NULL,
	`emergency_stop` integer DEFAULT 0 NOT NULL,
	`stopped_reason` text,
	`seq_within_run` integer NOT NULL,
	`next_variant_seq` integer DEFAULT 1 NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `tests_run_idx` ON `tests` (`run_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `variants` (
	`id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`name` text NOT NULL,
	`key` text NOT NULL,
	`is_control` integer DEFAULT 0 NOT NULL,
	`weight` integer DEFAULT 50 NOT NULL,
	`impressions` integer DEFAULT 0 NOT NULL,
	`conversions` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`changes` text DEFAULT '[]' NOT NULL,
	`claim_safety_flags` text DEFAULT '[]' NOT NULL,
	`requires_review` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `variants_test_idx` ON `variants` (`test_id`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `analytics_events` (
	`id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`variant_id` text NOT NULL,
	`session_id` text NOT NULL,
	`visitor_id` text NOT NULL,
	`event_type` text NOT NULL,
	`page_url` text,
	`revenue` integer,
	`created_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `brand_contexts` (
	`id` text PRIMARY KEY NOT NULL,
	`domain_id` text NOT NULL UNIQUE,
	`brand_name` text,
	`product_description` text,
	`tone_of_voice` text,
	`allowed_claims` text DEFAULT '[]' NOT NULL,
	`forbidden_claims` text DEFAULT '[]' NOT NULL,
	`forbidden_words` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `brand_docs` (
	`id` text PRIMARY KEY NOT NULL,
	`domain_id` text NOT NULL,
	`filename` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer DEFAULT 0 NOT NULL,
	`r2_key` text NOT NULL UNIQUE,
	`content_text` text,
	`parse_status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `account_api_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_prefix` text NOT NULL UNIQUE,
	`token_hash` text NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`revoked_at` integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `request_rates` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`window_start` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `subscription` (
	`id` text PRIMARY KEY NOT NULL,
	`plan` text NOT NULL,
	`reference_id` text NOT NULL,
	`stripe_customer_id` text,
	`stripe_subscription_id` text,
	`status` text DEFAULT 'incomplete' NOT NULL,
	`billing_interval` text,
	`created_at` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `url_audits` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`host` text NOT NULL,
	`requester_hash` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`leaks_json` text DEFAULT '[]' NOT NULL,
	`previews_json` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `weekly_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`domain_id` text NOT NULL,
	`week_start_ms` integer NOT NULL,
	`tests_run_count` integer DEFAULT 0 NOT NULL,
	`losers_killed_count` integer DEFAULT 0 NOT NULL,
	`winner_test_id` text,
	`winner_confidence` integer,
	`est_monthly_lift_usd` integer,
	`proof_hash` text,
	`bake_diff` text,
	`sent_at` integer,
	`created_at` integer DEFAULT 0 NOT NULL
);
