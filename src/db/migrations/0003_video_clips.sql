CREATE TABLE "clip_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clip_id" uuid NOT NULL,
	"attempt_no" integer NOT NULL,
	"provider_job_id" text,
	"request" jsonb NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "clip_attempts_attempt_no" CHECK ("clip_attempts"."attempt_no" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "clips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"idea" text NOT NULL,
	"aspect_ratio" text NOT NULL,
	"preset" text NOT NULL,
	"status" text NOT NULL,
	"failed_step" text,
	"error" text,
	"image_prompt" text,
	"motion_prompt" text,
	"image_model" text NOT NULL,
	"video_model" text,
	"seconds" integer NOT NULL,
	"resolution" text NOT NULL,
	"has_picture" boolean DEFAULT false NOT NULL,
	"picture_file" text,
	"still_file" text,
	"still_version" integer DEFAULT 0 NOT NULL,
	"video_file" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_spend" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clip_id" uuid,
	"kind" text NOT NULL,
	"model" text NOT NULL,
	"usd" double precision NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clip_attempts" ADD CONSTRAINT "clip_attempts_clip_id_clips_id_fk" FOREIGN KEY ("clip_id") REFERENCES "public"."clips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_spend" ADD CONSTRAINT "media_spend_clip_id_clips_id_fk" FOREIGN KEY ("clip_id") REFERENCES "public"."clips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clip_attempts_clip_attempt" ON "clip_attempts" USING btree ("clip_id","attempt_no");--> statement-breakpoint
CREATE INDEX "clips_status" ON "clips" USING btree ("status");--> statement-breakpoint
CREATE INDEX "clips_created" ON "clips" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "media_spend_created" ON "media_spend" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "media_spend_clip" ON "media_spend" USING btree ("clip_id");