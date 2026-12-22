import type { FeatureSettings, Miss, MissFix, ProjectSettings } from "../types";

/**
 * The page's writes to this module's own API. Each answers what the server made, or the
 * one sentence the server refused with, which the form shows as it is.
 */

export type Done<T> = { ok: true; value: T } | { ok: false; error: string };

const NO_ANSWER = "The app's server did not answer. Check that it is running, then try again.";

async function send<T>(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<Done<T>> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (!res) return { ok: false, error: NO_ANSWER };
  const answer: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.ok) return { ok: true, value: answer as T };
  const error = (answer as { error?: unknown } | null)?.error;
  return { ok: false, error: typeof error === "string" ? error : NO_ANSWER };
}

export type ProjectFiles = Pick<ProjectSettings, "instructionFile" | "ciWorkflow" | "upkeepWorkflow" | "lessonsFile">;

export const addProject = (project: { name: string; repo: string; key?: string }) =>
  send<ProjectSettings>("POST", "/api/workflow/projects", project);

export const changeProject = (id: string, change: Partial<ProjectFiles & { name: string; repo: string }>) =>
  send<ProjectSettings>("PATCH", `/api/workflow/projects/${id}`, change);

export const removeProject = (id: string) => send<null>("DELETE", `/api/workflow/projects/${id}`);

/** A feature as the form sends it: its key, and only the fields the owner set. The server fills in the rest from the key. */
export type NewFeature = { key: string } & Partial<Omit<FeatureSettings, "id" | "key">>;

export const addFeature = (projectId: string, feature: NewFeature) =>
  send<FeatureSettings>("POST", `/api/workflow/projects/${projectId}/features`, feature);

export const removeFeature = (id: string) => send<null>("DELETE", `/api/workflow/features/${id}`);

export const addMiss = (featureId: string, miss: { what: string; stage: number; fix: MissFix; pr: number | null }) =>
  send<Miss>("POST", `/api/workflow/features/${featureId}/misses`, miss);

/** Names the pull request of a miss that was logged without one. */
export const changeMiss = (id: string, pr: number | null) => send<Miss>("PATCH", `/api/workflow/misses/${id}`, { pr });

export const removeMiss = (id: string) => send<null>("DELETE", `/api/workflow/misses/${id}`);
