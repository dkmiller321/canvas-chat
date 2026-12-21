import { buildBoard, listedEvents, RECENT_EVENTS } from "./board";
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
import * as store from "./store";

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
  return project ? { status: 200, body: project } : NOT_FOUND;
}

export async function removeProject(rawId: string): Promise<Answer> {
  const id = idOf(rawId);
  return id && (await store.deleteProject(id)) ? { status: 204 } : NOT_FOUND;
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
  return feature ? { status: 201, body: feature } : exists(`The key ${key}`);
}

export async function changeFeature(rawId: string, body: unknown): Promise<Answer> {
  const id = idOf(rawId);
  if (!id || !(await store.getFeature(id))) return NOT_FOUND;
  const parsed = featureChange.safeParse(body);
  if (!parsed.success) return refused(problemOf(parsed.error));
  const feature = await store.updateFeature(id, parsed.data);
  return feature ? { status: 200, body: feature } : NOT_FOUND;
}

export async function removeFeature(rawId: string): Promise<Answer> {
  const id = idOf(rawId);
  return id && (await store.deleteFeature(id)) ? { status: 204 } : NOT_FOUND;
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

export async function board(rawProjectId: string): Promise<Answer> {
  const projectId = idOf(rawProjectId);
  const project = projectId ? await store.getProject(projectId) : null;
  if (!project) return NOT_FOUND;
  const [features, groups, recent, misses] = await Promise.all([
    store.listFeatures(project.id),
    store.eventGroups(project.id),
    store.recentEvents(project.id, RECENT_EVENTS),
    store.listMisses(project.id),
  ]);
  return {
    status: 200,
    body: buildBoard({ project, features, groups, recent, misses, github: { status: "setup" }, now: new Date() }),
  };
}

// ---- misses ----

export async function addMiss(rawFeatureId: string, body: unknown): Promise<Answer> {
  const featureId = idOf(rawFeatureId);
  if (!featureId || !(await store.getFeature(featureId))) return NOT_FOUND;
  const parsed = missRequest.safeParse(body);
  if (!parsed.success) return refused(problemOf(parsed.error));
  return { status: 201, body: await store.insertMiss(featureId, parsed.data) };
}

export async function changeMiss(rawId: string, body: unknown): Promise<Answer> {
  const id = idOf(rawId);
  if (!id || !(await store.projectOfMiss(id))) return NOT_FOUND;
  const parsed = missChange.safeParse(body);
  if (!parsed.success) return refused(problemOf(parsed.error));
  const miss = await store.updateMiss(id, parsed.data.pr);
  return miss ? { status: 200, body: miss } : NOT_FOUND;
}

export async function removeMiss(rawId: string): Promise<Answer> {
  const id = idOf(rawId);
  return id && (await store.deleteMiss(id)) ? { status: 204 } : NOT_FOUND;
}
