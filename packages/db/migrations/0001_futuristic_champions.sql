CREATE TYPE "public"."post_status" AS ENUM('uploading', 'scheduled', 'published', 'failed', 'deleted_on_platform');--> statement-breakpoint
CREATE TABLE "scheduled_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connected_account_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"hashtags" text[] DEFAULT '{}'::text[] NOT NULL,
	"ai_generated" boolean DEFAULT true NOT NULL,
	"video_file" text NOT NULL,
	"publish_at" timestamp with time zone NOT NULL,
	"status" "post_status" DEFAULT 'uploading' NOT NULL,
	"platform_video_id" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scheduled_posts" ADD CONSTRAINT "scheduled_posts_connected_account_id_connected_accounts_id_fk" FOREIGN KEY ("connected_account_id") REFERENCES "public"."connected_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_posts_account" ON "scheduled_posts" USING btree ("connected_account_id","publish_at");