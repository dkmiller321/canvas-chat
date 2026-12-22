import { env } from "@/lib/env";
import { facts } from "./app";
import { buildBoard, listedEvents, RECENT_EVENTS, type BoardInput } from "./board";
import {
  featureChange,
  featureRequest,
  missChange,
  missRequest,
  problemOf,
  projectChange,
  projectRequest,
  rowId,
} from "./convention";
import { featureDefaults, keyFromRepo } from "./defaults";
import { readEvent } from "./events";
import { GITHUB_SCRIPTS, pickScript, scriptRequest } from "./github/mock";
import type { Facts, Subject } from "./keep";
import * as store from "./store";
import type { Board, ProjectSettings } from "./types";

/**
 * What each Workflow route answers (docs/E2E_TESTS.md §9.2). The route files only pass
 * the request in and send the answer out.
 */

export type Answer = { status: number; body?: unknown };

const NOT_FOUND: Answer = { status: 404, body: { error: "Not found." } };
const refused = (error: string): Answer => ({ status: 400, body: { error } });
const exists = (what: string): Answer => ({ status: 409, body: { error: `${what} is taken.`, code: "exists" } });

export const respond = ({ status, body }: Answer) =>
  body === undefined ? new Response(null, { status }) : Response.json(body, { status });

/** The answer to a method a route does not take. The event log has no route that changes or removes an event. */
export const notAllowed = (allow: string) =>
  Response.json({ error: `This address takes ${allow} only.` }, { status: 405, headers: { allow } });

/** A request's JSON body, or null when it is not JSON. */
export const jsonOf = (req: Request): Promise<unknown> => req.json().catch(() => null);

const idOf = (value: string) => {
  const id = rowId.safeParse(value);
  return id.success ? id.data : null;
};

// ---- projects ----

export async function listProjects(): Promise<Answer> {
  return { status: 200, body: await store.listProjects() };
}

export async function addProject(body: unknown): Promise<Answer> {
  const parsed = projectRequest.safeParse(body);
  if (!parsed.success) return refused(problemOf(parsed.error));
  const { key, ...rest } = parsed.data;
  const project = await store.insertProject({ ...rest, key: key ?? keyFromRepo(rest.repo) });
  return project ? { status: 201, body: project } : exists(`The key ${key ?? keyFromRepo(rest.repo)}`);
}

export async function changeProject(rawId: string, body: unknown): Promise<Answer> {
  const id = idOf(rawId);
  if (!id || !(await store.getProject(id))) return NOT_FOUND;
  const parsed = projectChange.safeParse(body);
  if (!parsed.success) return refused(problemOf(parsed.error));
  const project = await store.updateProject(id, parsed.data);
  facts().forget(id);
  return project ? { status: 200, body: project } : NOT_FOUND;
}

export async function removeProject(rawId: string): Promise<Answer> {
  const id = idOf(rawId);
  if (!id || !(await store.deleteProject(id))) return NOT_FOUND;
  facts().forget(id);
  return { status: 204 };
}

// ---- features ----

export async function addFeature(rawProjectId: string, body: unknown): Promise<Answer> {
  const projectId = idOf(rawProjectId);
  if (!projectId || !(await store.getProject(projectId))) return NOT_FOUND;
  const parsed = featureRequest.safeParse(body);
  if (!parsed.success) return refused(problemOf(parsed.error));
  const { key, ...set } = parsed.data;
  const defaults = featureDefaults(key);
  const feature = await store.insertFeature(projectId, {
    key,
    title: set.title ?? defaults.title,
    specPath: set.specPath ?? defaults.specPath,
    specMarker: set.specMarker ?? defaults.specMarker,
    testPaths: set.testPaths ?? defaults.testPaths,
    codePaths: set.codePaths ?? defaults.codePaths,
    branch: set.branch ?? defaults.branch,
  });
  if (!feature) return exists(`The key ${key}`);
  facts().forget(projectId);
  return { status: 201, body: feature };
}

export async function changeFeature(rawId: string, body: unknown): Promise<Answer> {
  const id = idOf(rawId);
  const before = id ? await store.getFeature(id) : null;
  if (!id || !before) return NOT_FOUND;
  const parsed = featureChange.safeParse(body);
  if (!parsed.success) return refused(problemOf(parsed.error));
  const feature = await store.updateFeature(id, parsed.data);
  facts().forget(before.projectId);
  return feature ? { status: 200, body: feature } : NOT_FOUND;
}

export async function removeFeature(rawId: string): Promise<Answer> {
  const id = idOf(rawId);
  const before = id ? await store.getFeature(id) : null;
  if (!id || !before || !(await store.deleteFeature(id))) return NOT_FOUND;
  facts().forget(before.projectId);
  return { status: 204 };
}

// ---- events ----

/** The ingest endpoint (W4): a small, closed set of fields, and nothing else is stored. */
export async function takeEvent(req: Request): Promise<Answer> {
  const read = await readEvent(req);
  if (!read.ok) return { status: read.status, body: { error: read.error } };
  const { project: key, tool, branch, path, stage, at } = read.event;
  const project = await store.getProjectByKey(key);
  if (!project) return { status: 404, body: { error: `No tracked project has the key ${key}.` } };
  await store.insertEvent(project.id, {
    tool,
    branch: branch ?? null,
    path: path ?? null,
    stage: stage ?? null,
    at: at === undefined ? new Date() : new Date(at),
  });
  return { status: 202, body: { ok: true } };
}

const LIST_DEFAULT = 50;
const LIST_MAX = 200;

export async function listEvents(rawProjectId: string, rawLimit: string | null): Promise<Answer> {
  const projectId = idOf(rawProjectId);
  const project = projectId ? await store.getProject(projectId) : null;
  if (!project) return NOT_FOUND;
  const asked = rawLimit === null ? LIST_DEFAULT : Number(rawLimit);
  if (!Number.isInteger(asked) || asked < 1) return refused(`The limit is a whole number from 1 to ${LIST_MAX}.`);
  const [events, features] = await Promise.all([
    store.recentEvents(project.id, Math.min(asked, LIST_MAX)),
    store.listFeatures(project.id),
  ]);
  return { status: 200, body: listedEvents(events, project, features) };
}

// ---- the board ----

type Rows = Pick<BoardInput, "project" | "features" | "groups" | "recent" | "misses">;

async function rowsOf(rawProjectId: string): Promise<Rows | null> {
  const projectId = idOf(rawProjectId);
  const project = projectId ? await store.getProject(projectId) : null;
  if (!project) return null;
  const [features, groups, recent, misses] = await Promise.all([
    store.listFeatures(project.id),
    store.eventGroups(project.id),
    store.recentEvents(project.id, RECENT_EVENTS),
    store.listMisses(project.id),
  ]);
  return { project, features, groups, recent, misses };
}

/** What GitHub is read for: the project, its features, and the pull requests its misses name. */
const subjectOf = ({ project, features, misses }: Rows): Subject => ({
  project,
  features,
  missPulls: misses.flatMap((miss) => (miss.pr === null ? [] : [miss.pr])),
});

const built = (rows: Rows, github: Facts): Board =>
  buildBoard({ ...rows, github, upkeepMaxAgeDays: env().upkeepMaxAgeDays, now: new Date() });

const boardOf = (rows: Rows, github: Facts): Answer => ({ status: 200, body: built(rows, github) });

/**
 * The rows with the project's events as they are now. GitHub can take seconds to answer,
 * and an event that arrived meanwhile belongs on the board its facts are shown with:
 * without this, Refresh answered with a strip older than the one already on the page.
 */
async function withEventsOfNow(rows: Rows): Promise<Rows> {
  const [groups, recent] = await Promise.all([
    store.eventGroups(rows.project.id),
    store.recentEvents(rows.project.id, RECENT_EVENTS),
  ]);
  return { ...rows, groups, recent };
}

/** The board. It reads GitHub's facts when what is kept is over 60 seconds old (W12). */
export async function board(rawProjectId: string): Promise<Answer> {
  const rows = await rowsOf(rawProjectId);
  if (!rows) return NOT_FOUND;
  const github = await facts().current(subjectOf(rows));
  return boardOf(await withEventsOfNow(rows), github);
}

/** The board after a new read of GitHub's facts, whatever is kept. */
export async function refresh(rawProjectId: string): Promise<Answer> {
  const rows = await rowsOf(rawProjectId);
  if (!rows) return NOT_FOUND;
  const github = await facts().refresh(subjectOf(rows));
  return boardOf(await withEventsOfNow(rows), github);
}

/** The board from whatever is kept. The strip asks this every few seconds, so it never calls GitHub (W15). */
export async function live(rawProjectId: string): Promise<Answer> {
  const rows = await rowsOf(rawProjectId);
  return rows ? boardOf(rows, facts().kept(subjectOf(rows))) : NOT_FOUND;
}

/**
 * What the page opens with (W1): the tracked projects, and the board of the one asked for
 * by key, or else of the first. GitHub is read as for the board's own address.
 */
export async function openPage(key: string | undefined): Promise<{ projects: ProjectSettings[]; board: Board | null }> {
  const projects = await store.listProjects();
  const project = projects.find((one) => one.key === key) ?? projects[0];
  const rows = project ? await rowsOf(project.id) : null;
  // Removed since it was listed: list again, so the projects that are left do not hide behind "no project".
  if (project && !rows) return openPage(undefined);
  if (!rows) return { projects, board: null };
  const github = await facts().current(subjectOf(rows));
  return { projects, board: built(await withEventsOfNow(rows), github) };
}

/** Test-only: pick the fake GitHub's script and empty what is kept, so the next read shows it. */
export function pickGitHubScript(body: unknown): Answer {
  const parsed = scriptRequest.safeParse(body);
  if (!parsed.success) return refused(`script must be one of: ${GITHUB_SCRIPTS.join(", ")}`);
  pickScript(parsed.data.script);
  facts().forget();
  return { status: 200, body: { ok: true } };
}

// ---- misses ----

export async function addMiss(rawFeatureId: string, body: unknown): Promise<Answer> {
  const featureId = idOf(rawFeatureId);
  const feature = featureId ? await store.getFeature(featureId) : null;
  if (!featureId || !feature) return NOT_FOUND;
  const parsed = missRequest.safeParse(body);
  if (!parsed.success) return refused(problemOf(parsed.error));
  const miss = await store.insertMiss(featureId, parsed.data);
  facts().forget(feature.projectId);
  return { status: 201, body: miss };
}

export async function changeMiss(rawId: string, body: unknown): Promise<Answer> {
  const id = idOf(rawId);
  const projectId = id ? await store.projectOfMiss(id) : null;
  if (!id || !projectId) return NOT_FOUND;
  const parsed = missChange.safeParse(body);
  if (!parsed.success) return refused(problemOf(parsed.error));
  const miss = await store.updateMiss(id, parsed.data.pr);
  facts().forget(projectId);
  return miss ? { status: 200, body: miss } : NOT_FOUND;
}

export async function removeMiss(rawId: string): Promise<Answer> {
  const id = idOf(rawId);
  const projectId = id ? await store.projectOfMiss(id) : null;
  if (!id || !projectId || !(await store.deleteMiss(id))) return NOT_FOUND;
  facts().forget(projectId);
  return { status: 204 };
}
