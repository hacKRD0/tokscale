ALTER TABLE "private_session_days" ADD COLUMN "bucket_timezone" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE "private_session_days" DROP CONSTRAINT "private_session_days_user_id_day_client_session_device_pk";--> statement-breakpoint
ALTER TABLE "private_session_days" ADD CONSTRAINT "private_session_days_scope_pk" PRIMARY KEY("user_id","bucket_timezone","day","client","session","device");
