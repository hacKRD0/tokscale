CREATE TABLE "private_login_limit" (
	"key" text PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"attempts" integer NOT NULL
);
