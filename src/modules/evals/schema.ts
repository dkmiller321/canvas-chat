import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** The Evals module's tables. drizzle-kit reads every src/modules/<id>/schema.ts (drizzle.config.ts). */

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
