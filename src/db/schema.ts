import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const conversations = pgTable("conversations", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  model: text("model").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    // Insertion order; created_at alone can tie within one request.
    seq: bigserial("seq", { mode: "number" }).notNull(),
    role: text("role", { enum: ["user", "assistant", "system"] }).notNull(),
    parts: jsonb("parts").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_conversation_seq").on(t.conversationId, t.seq)],
);

export const artifacts = pgTable(
  "artifacts",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["document", "diagram", "code"] }).notNull(),
    title: text("title").notNull(),
    /** Code artifacts only: the language id (e.g. "python"). */
    language: text("language"),
    // Null only for a diagram whose Mermaid source has not been converted yet.
    currentVersionId: uuid("current_version_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("artifacts_conversation").on(t.conversationId)],
);

export const artifactVersions = pgTable(
  "artifact_versions",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    artifactId: uuid("artifact_id")
      .notNull()
      .references(() => artifacts.id, { onDelete: "cascade" }),
    versionNo: integer("version_no").notNull(),
    content: text("content").notNull(),
    author: text("author", { enum: ["user", "ai"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("artifact_versions_artifact_version").on(t.artifactId, t.versionNo)],
);

/** One eval run: the built-in suite on one to four models (PRD Addendum C). */
export const evalRuns = pgTable("eval_runs", {
  id: uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  suiteVersion: integer("suite_version").notNull(),
  models: jsonb("models").$type<string[]>().notNull(),
  groups: jsonb("groups").$type<string[]>().notNull(),
  attemptsPerCase: integer("attempts_per_case").notNull(),
  /** Dollars. */
  costCap: doublePrecision("cost_cap").notNull(),
  /** Attempts planned: models x cases x attempts. Stored because the suite can change after the run. */
  total: integer("total").notNull(),
  status: text("status", { enum: ["running", "done", "cancelled", "capped", "interrupted"] }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

/** One attempt of one case on one model. Rows are written once and never updated. */
export const evalResults = pgTable(
  "eval_results",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    runId: uuid("run_id")
      .notNull()
      .references(() => evalRuns.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    caseId: text("case_id").notNull(),
    attemptNo: integer("attempt_no").notNull(),
    outcome: text("outcome", { enum: ["pass", "fail", "not_run"] }).notNull(),
    failedCheck: text("failed_check"),
    reason: text("reason"),
    /** Set on a pass: true when the first model call was enough. */
    firstTry: boolean("first_try"),
    durationMs: integer("duration_ms").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    /** Dollars, as the provider reported them. */
    cost: doublePrecision("cost").notNull(),
    /** What the model sent: each call's text and tool calls. */
    transcript: jsonb("transcript").notNull(),
  },
  (t) => [uniqueIndex("eval_results_attempt").on(t.runId, t.model, t.caseId, t.attemptNo)],
);
