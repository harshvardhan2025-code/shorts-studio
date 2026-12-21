ALTER TABLE "generated_shorts" ALTER COLUMN "connected_account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pipeline_runs" ALTER COLUMN "connected_account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "generated_shorts" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "pipeline_runs" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "generated_shorts" ADD CONSTRAINT "generated_shorts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pipeline_runs" ADD CONSTRAINT "pipeline_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_shorts_user" ON "generated_shorts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ix_runs_user" ON "pipeline_runs" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "generated_shorts" ADD CONSTRAINT "ck_shorts_owner" CHECK ("generated_shorts"."connected_account_id" is not null or "generated_shorts"."user_id" is not null);--> statement-breakpoint
ALTER TABLE "pipeline_runs" ADD CONSTRAINT "ck_runs_owner" CHECK ("pipeline_runs"."connected_account_id" is not null or "pipeline_runs"."user_id" is not null);