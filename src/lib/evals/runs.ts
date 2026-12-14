import { asc, count, desc, eq, sql } from "drizzle-orm";
import { db, type Db } from "@/db/client";
import { evalResults, evalRuns } from "@/db/schema";
import type { AttemptResult } from "./attempt";
import { groupOfCase, type Step } from "./case";
import { summarize } from "./summary";

/** Storage for runs and their results (PRD Addendum C, data model). */

export type RunStatus = (typeof evalRuns.$inferSelect)["status"];
export type NewRun = Pick<
  typeof evalRuns.$inferInsert,
  "id" | "suiteVersion" | "models" | "groups" | "attemptsPerCase" | "costCap" | "total"
>;
export type NewResult = AttemptResult & { model: string; caseId: string; attemptNo: number };

export async function createRun(run: NewRun) {
  await db.insert(evalRuns).values({ ...run, status: "running" });
}

export async function insertResults(runId: string, results: NewResult[]) {
  if (results.length > 0) await db.insert(evalResults).values(results.map((r) => ({ ...r, runId })));
}

export async function finishRun(id: string, status: RunStatus) {
  await db.update(evalRuns).set({ status, finishedAt: new Date() }).where(eq(evalRuns.id, id));
}

/**
 * A run cannot outlive the server process it runs in, so one that is still
 * "running" at startup was cut off. Returns the statement; the caller runs it.
 */
export function interruptRunning(d: Pick<Db, "update">) {
  return d
    .update(evalRuns)
    .set({ status: "interrupted", finishedAt: sql`now()` })
    .where(eq(evalRuns.status, "running"));
}

/** Every run, newest first. */
export async function listRuns() {
  const rows = await db.select().from(evalRuns).orderBy(desc(evalRuns.createdAt));
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    suiteVersion: r.suiteVersion,
    models: r.models,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** A run with its progress and its summary per model and group, or null. */
export async function getRun(id: string) {
  const [run] = await db.select().from(evalRuns).where(eq(evalRuns.id, id));
  if (!run) return null;
  const rows = await db
    .select({
      model: evalResults.model,
      caseId: evalResults.caseId,
      outcome: evalResults.outcome,
      firstTry: evalResults.firstTry,
      durationMs: evalResults.durationMs,
      cost: evalResults.cost,
    })
    .from(evalResults)
    .where(eq(evalResults.runId, id));
  return {
    id: run.id,
    status: run.status,
    suiteVersion: run.suiteVersion,
    models: run.models,
    groups: run.groups,
    attemptsPerCase: run.attemptsPerCase,
    costCap: run.costCap,
    createdAt: run.createdAt.toISOString(),
    progress: { done: rows.length, total: run.total },
    summary: summarize(run.models, run.groups, rows),
  };
}

/** Every stored attempt of a run, or null when there is no such run. */
export async function getResults(runId: string) {
  const [found] = await db.select({ n: count() }).from(evalRuns).where(eq(evalRuns.id, runId));
  if (!found?.n) return null;
  const rows = await db
    .select()
    .from(evalResults)
    .where(eq(evalResults.runId, runId))
    .orderBy(asc(evalResults.model), asc(evalResults.caseId), asc(evalResults.attemptNo));
  return rows.map(({ id: _id, runId: _runId, ...r }) => ({
    ...r,
    group: groupOfCase(r.caseId),
    transcript: r.transcript as Step[],
  }));
}

/** The JSON the run routes answer with. */
export type RunListItem = Awaited<ReturnType<typeof listRuns>>[number];
export type RunDto = NonNullable<Awaited<ReturnType<typeof getRun>>>;
export type ResultDto = NonNullable<Awaited<ReturnType<typeof getResults>>>[number];

/** Delete a finished run and its results. The active run is refused. */
export async function deleteRun(id: string): Promise<"deleted" | "active" | "missing"> {
  const [run] = await db.select({ status: evalRuns.status }).from(evalRuns).where(eq(evalRuns.id, id));
  if (!run) return "missing";
  if (run.status === "running") return "active";
  await db.delete(evalRuns).where(eq(evalRuns.id, id));
  return "deleted";
}

/** Test reset: remove every run. */
export async function clearRuns() {
  await db.execute(sql`truncate table eval_results, eval_runs`);
}
