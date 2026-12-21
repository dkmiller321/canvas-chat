import { asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import type { StoredEvent, StoredMiss } from "./board";
import type { EventGroup } from "./events";
import { isStageNo, type StageNo } from "./method";
import { workflowEvents, workflowFeatures, workflowMisses, workflowProjects } from "./schema";
import type { FeatureSettings, Miss, MissFix, ProjectSettings } from "./types";

/** Storage for tracked projects, their features, their events and their misses. */

type ProjectRow = typeof workflowProjects.$inferSelect;
type FeatureRow = typeof workflowFeatures.$inferSelect;
type MissRow = typeof workflowMisses.$inferSelect;

export type NewProject = Omit<ProjectSettings, "id">;
export type NewFeature = Omit<FeatureSettings, "id">;
export type NewEvent = { tool: string; path: string | null; branch: string | null; stage: StageNo | null; at: Date };
export type NewMiss = Omit<Miss, "id">;

const projectOf = ({ createdAt: _createdAt, ...project }: ProjectRow): ProjectSettings => project;

const featureOf = (row: FeatureRow): FeatureSettings => ({
  id: row.id,
  key: row.key,
  title: row.title,
  branch: row.branch,
  specPath: row.specPath,
  specMarker: row.specMarker,
  testPaths: row.testPaths,
  codePaths: row.codePaths,
});

/** A stage column, which the table checks to hold 1 to 8. */
function stageOf(value: number): StageNo {
  if (!isStageNo(value)) throw new Error(`A stored stage is ${value}, outside 1 to 8`);
  return value;
}

const missOf = (row: MissRow): Miss => ({
  id: row.id,
  what: row.what,
  stage: stageOf(row.stage),
  fix: row.fix,
  pr: row.prNumber,
});

// ---- projects ----

/** Every tracked project, oldest first. */
export async function listProjects(): Promise<ProjectSettings[]> {
  const rows = await db.select().from(workflowProjects).orderBy(asc(workflowProjects.createdAt));
  return rows.map(projectOf);
}

export async function getProject(id: string): Promise<ProjectSettings | null> {
  const [row] = await db.select().from(workflowProjects).where(eq(workflowProjects.id, id));
  return row ? projectOf(row) : null;
}

export async function getProjectByKey(key: string): Promise<ProjectSettings | null> {
  const [row] = await db.select().from(workflowProjects).where(eq(workflowProjects.key, key));
  return row ? projectOf(row) : null;
}

/** Null when the key is taken. */
export async function insertProject(project: NewProject): Promise<ProjectSettings | null> {
  const [row] = await db.insert(workflowProjects).values(project).onConflictDoNothing().returning();
  return row ? projectOf(row) : null;
}

export async function updateProject(
  id: string,
  change: Partial<Omit<NewProject, "key">>,
): Promise<ProjectSettings | null> {
  if (Object.keys(change).length === 0) return getProject(id);
  const [row] = await db.update(workflowProjects).set(change).where(eq(workflowProjects.id, id)).returning();
  return row ? projectOf(row) : null;
}

/** Removes the project with its features, events and misses. False when there is no such project. */
export async function deleteProject(id: string): Promise<boolean> {
  const rows = await db
    .delete(workflowProjects)
    .where(eq(workflowProjects.id, id))
    .returning({ id: workflowProjects.id });
  return rows.length > 0;
}

// ---- features ----

/** A project's features, in the order they were added. */
export async function listFeatures(projectId: string): Promise<FeatureSettings[]> {
  const rows = await db
    .select()
    .from(workflowFeatures)
    .where(eq(workflowFeatures.projectId, projectId))
    .orderBy(asc(workflowFeatures.createdAt));
  return rows.map(featureOf);
}

/** A feature with the id of its project. */
export async function getFeature(id: string): Promise<(FeatureSettings & { projectId: string }) | null> {
  const [row] = await db.select().from(workflowFeatures).where(eq(workflowFeatures.id, id));
  return row ? { ...featureOf(row), projectId: row.projectId } : null;
}

/** Null when the project already has the key. */
export async function insertFeature(projectId: string, feature: NewFeature): Promise<FeatureSettings | null> {
  const [row] = await db
    .insert(workflowFeatures)
    .values({ ...feature, projectId })
    .onConflictDoNothing()
    .returning();
  return row ? featureOf(row) : null;
}

export async function updateFeature(
  id: string,
  change: Partial<Omit<NewFeature, "key">>,
): Promise<FeatureSettings | null> {
  const [row] =
    Object.keys(change).length === 0
      ? await db.select().from(workflowFeatures).where(eq(workflowFeatures.id, id))
      : await db.update(workflowFeatures).set(change).where(eq(workflowFeatures.id, id)).returning();
  return row ? featureOf(row) : null;
}

/** Removes the feature with its misses. Its events stay in the log. */
export async function deleteFeature(id: string): Promise<boolean> {
  const rows = await db
    .delete(workflowFeatures)
    .where(eq(workflowFeatures.id, id))
    .returning({ id: workflowFeatures.id });
  return rows.length > 0;
}

// ---- events: added and read, never changed ----

export async function insertEvent(projectId: string, event: NewEvent): Promise<void> {
  await db.insert(workflowEvents).values({ ...event, projectId });
}

/** A project's newest events, newest first. */
export async function recentEvents(projectId: string, limit: number): Promise<StoredEvent[]> {
  const rows = await db
    .select()
    .from(workflowEvents)
    .where(eq(workflowEvents.projectId, projectId))
    .orderBy(desc(workflowEvents.id))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    tool: row.tool,
    path: row.path,
    branch: row.branch,
    stage: row.stage === null ? null : stageOf(row.stage),
    at: row.at,
    receivedAt: row.receivedAt,
  }));
}

/** The whole log of a project, as one row for each branch, path and stage with events. */
export async function eventGroups(projectId: string): Promise<EventGroup[]> {
  const rows = await db
    .select({
      branch: workflowEvents.branch,
      path: workflowEvents.path,
      stage: workflowEvents.stage,
      count: sql<number>`count(*)::int`,
      last: sql`max(${workflowEvents.receivedAt})`.mapWith(workflowEvents.receivedAt),
    })
    .from(workflowEvents)
    .where(eq(workflowEvents.projectId, projectId))
    .groupBy(workflowEvents.branch, workflowEvents.path, workflowEvents.stage);
  return rows.map((row) => ({
    branch: row.branch,
    path: row.path,
    stage: row.stage === null ? null : stageOf(row.stage),
    count: row.count,
    last: row.last,
  }));
}

// ---- misses ----

/** Every miss of a project's features, oldest first. */
export async function listMisses(projectId: string): Promise<StoredMiss[]> {
  const rows = await db
    .select({ miss: workflowMisses })
    .from(workflowMisses)
    .innerJoin(workflowFeatures, eq(workflowMisses.featureId, workflowFeatures.id))
    .where(eq(workflowFeatures.projectId, projectId))
    .orderBy(asc(workflowMisses.createdAt));
  return rows.map(({ miss }) => ({ ...missOf(miss), featureId: miss.featureId }));
}

export async function insertMiss(featureId: string, miss: NewMiss): Promise<Miss> {
  const [row] = await db
    .insert(workflowMisses)
    .values({ featureId, what: miss.what, stage: miss.stage, fix: miss.fix satisfies MissFix, prNumber: miss.pr })
    .returning();
  if (!row) throw new Error("The miss was not stored");
  return missOf(row);
}

/** The id of the project a miss belongs to, or null when there is no such miss. */
export async function projectOfMiss(id: string): Promise<string | null> {
  const [row] = await db
    .select({ projectId: workflowFeatures.projectId })
    .from(workflowMisses)
    .innerJoin(workflowFeatures, eq(workflowMisses.featureId, workflowFeatures.id))
    .where(eq(workflowMisses.id, id));
  return row?.projectId ?? null;
}

export async function updateMiss(id: string, pr: number | null): Promise<Miss | null> {
  const [row] = await db.update(workflowMisses).set({ prNumber: pr }).where(eq(workflowMisses.id, id)).returning();
  return row ? missOf(row) : null;
}

export async function deleteMiss(id: string): Promise<boolean> {
  const rows = await db.delete(workflowMisses).where(eq(workflowMisses.id, id)).returning({ id: workflowMisses.id });
  return rows.length > 0;
}

/** Test-only: every tracked project, with its features, events and misses. Nothing else is touched. */
export async function clearWorkflow(): Promise<void> {
  await db.delete(workflowProjects);
}
