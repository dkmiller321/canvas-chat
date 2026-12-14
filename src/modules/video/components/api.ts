import type { VideoModels, VideoStatus } from "../models";
import type { ClipDetail, ClipSummary } from "../view";

/** Small fetch helpers for the Video page. */

export function postJson(url: string, body?: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
}

/** The parsed body of a GET, or null when the server refused it. */
async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { cache: "no-store" });
  return res.ok ? ((await res.json()) as T) : null;
}

/** The server's sentence for a refused request. */
export async function errorOf(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string" ? body.error : fallback;
}

export const loadStatus = () => getJson<VideoStatus>("/api/video/status");
export const loadClips = () => getJson<ClipSummary[]>("/api/video/clips");
export const loadClip = (id: string) => getJson<ClipDetail>(`/api/video/clips/${id}`);
export const loadModels = () => getJson<VideoModels>("/api/video/models");
