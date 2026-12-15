CREATE TABLE "pipeline_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"connected_account_id" uuid NOT NULL,
	"sample" boolean DEFAULT false NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"profile" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	"topic_count" integer DEFAULT 0 NOT NULL,
	"ready_count" integer DEFAULT 0 NOT NULL,
	"short_count" integer DEFAULT 0 NOT NULL,
	"cost_usd" real DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pipeline_runs" ADD CONSTRAINT "pipeline_runs_connected_account_id_connected_accounts_id_fk" FOREIGN KEY ("connected_account_id") REFERENCES "public"."connected_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_runs_account" ON "pipeline_runs" USING btree ("connected_account_id","started_at");