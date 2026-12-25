CREATE TABLE "voice_samples" (
	"user_id" uuid NOT NULL,
	"audio" "bytea" NOT NULL,
	"mime" text NOT NULL,
	"seconds" real NOT NULL,
	"lang" text NOT NULL,
	"source" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"use_where" text DEFAULT '' NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "voice_samples_user_id_lang_pk" PRIMARY KEY("user_id","lang")
);
--> statement-breakpoint
ALTER TABLE "voice_samples" ADD CONSTRAINT "voice_samples_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;