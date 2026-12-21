CREATE TABLE `packages` (
	`id` text PRIMARY KEY,
	`name` text DEFAULT '' NOT NULL,
	`type` text DEFAULT 'account-component' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`read_only` integer DEFAULT false NOT NULL,
	`files` text DEFAULT '{}' NOT NULL,
	`commitment` text DEFAULT '0x0000000000000000000000000000000000000000000000000000000000000000' NOT NULL,
	`exports` text DEFAULT '[]' NOT NULL,
	`dependencies` text DEFAULT '[]' NOT NULL,
	`metadata` text,
	`owner_key_hash` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "packages_type_check" CHECK("type" in ('library', 'account-component', 'authentication-component', 'note', 'transaction-script')),
	CONSTRAINT "packages_status_check" CHECK("status" in ('draft', 'compiled', 'error'))
);
