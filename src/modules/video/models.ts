import { windowStart } from "./cost";
import type { VideoDeps } from "./deps";
import type { ModelEntry, ModelRole } from "./types";

/** The models in use, whether they can do the job, and what the page says about both (PRD V14, "Models"). */

const ENV_NAMES: Record<ModelRole, string> = { image: "IMAGE_MODEL", video: "VIDEO_MODEL" };

export type ModelInUse = {
  /** Null when no model is set. */
  id: string | null;
  /** True when the model was chosen on the page. */
  saved: boolean;
  /** The provider's entry for the model. Null when it is not listed, or the list could not be loaded. */
  entry: ModelEntry | null;
  /** Why nothing can be generated with this role as it is, or null. */
  problem: string | null;
};

type Described = ModelEntry | null | "unreadable";

/** The provider's entry for a model. When the list cannot be loaded, the models in use keep working. */
const describe = (deps: VideoDeps, role: ModelRole, id: string): Promise<Described> =>
  deps.providers.catalog.describeModel(role, id).catch(() => "unreadable" as const);

function problemOf(role: ModelRole, id: string, described: Described): string | null {
  if (described === "unreadable") return null;
  if (described === null) return `${id} is not in the provider's list of ${role} models.`;
  return described.problem;
}

/**
 * The model of a role: the one saved on the page, or else the default. A saved choice
 * that no longer passes the checks falls back to the default.
 */
export async function modelInUse(deps: VideoDeps, role: ModelRole): Promise<ModelInUse> {
  const saved = await deps.choices.get(role);
  if (saved) {
    const described = await describe(deps, role, saved);
    if (problemOf(role, saved, described) === null) {
      return { id: saved, saved: true, entry: described === "unreadable" ? null : described, problem: null };
    }
  }
  const id = deps.defaults[role];
  if (!id) {
    const problem = `No ${role} model is set. Set ${ENV_NAMES[role]} in .env, or choose one on the Video page.`;
    return { id: null, saved: false, entry: null, problem };
  }
  const described = await describe(deps, role, id);
  return {
    id,
    saved: false,
    entry: described === "unreadable" ? null : described,
    problem: problemOf(role, id, described),
  };
}

export const spentLast24h = (deps: VideoDeps) => deps.store.spentSince(windowStart(deps.now()));

export type VideoStatus = {
  ready: boolean;
  /** One sentence for each reason nothing can be generated. */
  problems: string[];
  models: { text: string; image: string | null; video: string | null };
  clip: { seconds: number; resolution: string };
  /** List prices in dollars, or null when no price is known. */
  estimates: { still: number | null; clip: number | null };
  spend: { last24h: number; cap: number };
};

/** What GET /api/video/status answers (docs/E2E_TESTS.md §7.2). */
export async function videoStatus(deps: VideoDeps): Promise<VideoStatus> {
  const [text, image, video, last24h] = await Promise.all([
    deps.taskModel(),
    modelInUse(deps, "image"),
    modelInUse(deps, "video"),
    spentLast24h(deps),
  ]);
  const problems = [image.problem, video.problem].filter((p): p is string => p !== null);
  return {
    ready: problems.length === 0,
    problems,
    models: { text, image: image.id, video: video.id },
    clip: deps.clip,
    estimates: { still: image.entry?.usd ?? null, clip: video.entry?.usd ?? null },
    spend: { last24h, cap: deps.capUsd },
  };
}
