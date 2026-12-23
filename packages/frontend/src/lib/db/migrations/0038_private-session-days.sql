CREATE TABLE "private_session_days" (
	"user_id" uuid NOT NULL,
	"device" text NOT NULL,
	"device_name" text,
	"day" date NOT NULL,
	"client" text NOT NULL,
	"session" text NOT NULL,
	"parent" text,
	"observed_at" timestamp with time zone NOT NULL,
	"messages" bigint NOT NULL,
	"cells" jsonb NOT NULL,
	CONSTRAINT "private_session_days_user_id_day_client_session_device_pk" PRIMARY KEY("user_id","day","client","session","device")
);
--> statement-breakpoint
ALTER TABLE "private_session_days" ADD CONSTRAINT "private_session_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;