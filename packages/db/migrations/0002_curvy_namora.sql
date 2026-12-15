CREATE TABLE "generated_shorts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connected_account_id" uuid NOT NULL,
	"run_id" text NOT NULL,
	"sample" boolean DEFAULT false NOT NULL,
	"topic_title" text NOT NULL,
	"state" text NOT NULL,
	"title" text NOT NULL,
	"hook" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"hashtags" text[] DEFAULT '{}'::text[] NOT NULL,
	"ai_generated" boolean DEFAULT true NOT NULL,
	"duration_s" real,
	"cost_usd" real DEFAULT 0 NOT NULL,
	"checks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"video_file" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scheduled_posts" ADD COLUMN "generated_short_id" uuid;--> statement-breakpoint
ALTER TABLE "generated_shorts" ADD CONSTRAINT "generated_shorts_connected_account_id_connected_accounts_id_fk" FOREIGN KEY ("connected_account_id") REFERENCES "public"."connected_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_shorts_account" ON "generated_shorts" USING btree ("connected_account_id","created_at");--> statement-breakpoint
CREATE INDEX "ix_shorts_run" ON "generated_shorts" USING btree ("run_id");--> statement-breakpoint
ALTER TABLE "scheduled_posts" ADD CONSTRAINT "scheduled_posts_generated_short_id_generated_shorts_id_fk" FOREIGN KEY ("generated_short_id") REFERENCES "public"."generated_shorts"("id") ON DELETE set null ON UPDATE no action;