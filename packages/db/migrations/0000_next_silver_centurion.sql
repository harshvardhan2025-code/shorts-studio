CREATE TYPE "public"."account_status" AS ENUM('connected', 'reconnect_needed', 'disconnected');--> statement-breakpoint
CREATE TYPE "public"."platform" AS ENUM('youtube', 'instagram');--> statement-breakpoint
CREATE TABLE "channel_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connected_account_id" uuid NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"niche" text DEFAULT '' NOT NULL,
	"audience" text DEFAULT '' NOT NULL,
	"tone" text DEFAULT '' NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"keywords" text[] DEFAULT '{}'::text[] NOT NULL,
	"banned_topics" text[] DEFAULT '{}'::text[] NOT NULL,
	"shorts_per_run" integer DEFAULT 3 NOT NULL,
	"autofilled_fields" text[] DEFAULT '{}'::text[] NOT NULL,
	"embedding" vector(1536),
	"schedule" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "channel_profiles_connected_account_id_unique" UNIQUE("connected_account_id")
);
--> statement-breakpoint
CREATE TABLE "connected_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"platform" "platform" NOT NULL,
	"external_id" text NOT NULL,
	"handle" text,
	"title" text NOT NULL,
	"access_token_enc" text,
	"refresh_token_enc" text,
	"expires_at" timestamp with time zone,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" "account_status" DEFAULT 'connected' NOT NULL,
	"info" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_account_per_user" UNIQUE("user_id","platform","external_id")
);
--> statement-breakpoint
CREATE TABLE "past_topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"title" text NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_topic_once" UNIQUE("profile_id","fingerprint")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"plan" text DEFAULT 'free' NOT NULL,
	"credits_balance" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "channel_profiles" ADD CONSTRAINT "channel_profiles_connected_account_id_connected_accounts_id_fk" FOREIGN KEY ("connected_account_id") REFERENCES "public"."connected_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connected_accounts" ADD CONSTRAINT "connected_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "past_topics" ADD CONSTRAINT "past_topics_profile_id_channel_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."channel_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_accounts_user" ON "connected_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ix_past_topics_profile_fp" ON "past_topics" USING btree ("profile_id","fingerprint");