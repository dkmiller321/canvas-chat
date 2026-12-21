import { sql } from "drizzle-orm";
import { bigint, check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** The Workflow module's tables (PRD Addendum F, data model). GitHub's facts are not stored. */

/** One tracked repository. Its hooks send `key` with every event. */
export const workflowProjects = pgTable(
  "workflow_projects",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    key: text("key").notNull(),
    name: text("name").notNull(),
    /** `owner/name` on github.com. */
    repo: text("repo").notNull(),
    instructionFile: text("instruction_file").notNull(),
    ciWorkflow: text("ci_workflow").notNull(),
    upkeepWorkflow: text("upkeep_workflow"),
    lessonsFile: text("lessons_file"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("workflow_projects_key").on(t.key)],
);

/** One piece of work in a project, tied to its spec, tests, implementation and branch by the convention. */
export const workflowFeatures = pgTable(
  "workflow_features",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    projectId: uuid("project_id")
      .notNull()
      .references(() => workflowProjects.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    title: text("title").notNull(),
    specPath: text("spec_path").notNull(),
    specMarker: text("spec_marker"),
    testPaths: jsonb("test_paths").$type<string[]>().notNull(),
    codePaths: jsonb("code_paths").$type<string[]>().notNull(),
    branch: text("branch").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("workflow_features_project_key").on(t.projectId, t.key)],
);

/**
 * One finished tool call, as a tracked repository's hook reported it. Append-only: no
 * code path updates or deletes a row, and a row goes only with its project. The columns
 * are all there is to an event, so none can hold file contents or prompt text. The
 * feature and the stage an event stands for are worked out when the board is read.
 */
export const workflowEvents = pgTable(
  "workflow_events",
  {
    /** Counts up, so the order of arrival is the order of the ids. */
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => workflowProjects.id, { onDelete: "cascade" }),
    tool: text("tool").notNull(),
    path: text("path"),
    branch: text("branch"),
    /** The stage the reporter sent, or null when it sent none. */
    stage: integer("stage"),
    /** The hook's clock. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    /** The server's clock. */
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("workflow_events_project").on(t.projectId, t.id),
    check("workflow_events_stage", sql`${t.stage} between 1 and 8`),
  ],
);

/** Something that got through, logged by the owner against the stage that should have caught it. */
export const workflowMisses = pgTable(
  "workflow_misses",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    featureId: uuid("feature_id")
      .notNull()
      .references(() => workflowFeatures.id, { onDelete: "cascade" }),
    what: text("what").notNull(),
    stage: integer("stage").notNull(),
    /** What closes the loop: a test, or a rule in the instruction file. */
    fix: text("fix", { enum: ["test", "rule"] }).notNull(),
    /** The pull request that adds the test or the rule. It may be added later. */
    prNumber: integer("pr_number"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("workflow_misses_feature").on(t.featureId),
    check("workflow_misses_stage", sql`${t.stage} between 1 and 8`),
  ],
);
