CREATE TABLE "workflow_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "workflow_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"project_id" uuid NOT NULL,
	"tool" text NOT NULL,
	"path" text,
	"branch" text,
	"stage" integer,
	"at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_events_stage" CHECK ("workflow_events"."stage" between 1 and 8)
);
--> statement-breakpoint
CREATE TABLE "workflow_features" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"spec_path" text NOT NULL,
	"spec_marker" text,
	"test_paths" jsonb NOT NULL,
	"code_paths" jsonb NOT NULL,
	"branch" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workflow_misses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feature_id" uuid NOT NULL,
	"what" text NOT NULL,
	"stage" integer NOT NULL,
	"fix" text NOT NULL,
	"pr_number" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_misses_stage" CHECK ("workflow_misses"."stage" between 1 and 8)
);
--> statement-breakpoint
CREATE TABLE "workflow_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"repo" text NOT NULL,
	"instruction_file" text NOT NULL,
	"ci_workflow" text NOT NULL,
	"upkeep_workflow" text,
	"lessons_file" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workflow_events" ADD CONSTRAINT "workflow_events_project_id_workflow_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."workflow_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_features" ADD CONSTRAINT "workflow_features_project_id_workflow_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."workflow_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_misses" ADD CONSTRAINT "workflow_misses_feature_id_workflow_features_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."workflow_features"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workflow_events_project" ON "workflow_events" USING btree ("project_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "workflow_features_project_key" ON "workflow_features" USING btree ("project_id","key");--> statement-breakpoint
CREATE INDEX "workflow_misses_feature" ON "workflow_misses" USING btree ("feature_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workflow_projects_key" ON "workflow_projects" USING btree ("key");