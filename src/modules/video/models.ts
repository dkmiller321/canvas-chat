import { windowStart } from "./cost";
import type { VideoDeps } from "./deps";
import type { Outcome } from "./engine";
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

// --- The models the page shows and switches (V16) ---

/** A role's model in use: its id, whether it was chosen on the page, and the list price of one still or one clip. */
export type RoleInUse = { current: string | null; saved: boolean; usd: number | null };
export type RoleModels = RoleInUse & { options: ModelEntry[] };
export type ModelsInUse = Record<ModelRole, RoleInUse>;
export type VideoModels = Record<ModelRole, RoleModels>;

async function roleInUse(deps: VideoDeps, role: ModelRole): Promise<RoleInUse> {
  const model = await modelInUse(deps, role);
  return { current: model.id, saved: model.saved, usd: model.entry?.usd ?? null };
}

/** The two models in use, without the provider's lists: what the page needs before a list is opened. */
export async function modelsInUse(deps: VideoDeps): Promise<ModelsInUse> {
  const [image, video] = await Promise.all([roleInUse(deps, "image"), roleInUse(deps, "video")]);
  return { image, video };
}

async function roleModels(deps: VideoDeps, role: ModelRole): Promise<RoleModels> {
  const [inUse, options] = await Promise.all([
    roleInUse(deps, role),
    // A list that cannot be loaded is shown as empty; the model in use keeps working.
    deps.providers.catalog.listModels(role).catch((): ModelEntry[] => []),
  ]);
  return { ...inUse, options };
}

/** What GET /api/video/models answers (docs/E2E_TESTS.md §7.2). */
export async function videoModels(deps: VideoDeps): Promise<VideoModels> {
  const [image, video] = await Promise.all([roleModels(deps, "image"), roleModels(deps, "video")]);
  return { image, video };
}

/**
 * Saves the model of a role, or with null goes back to the default. A model is checked
 * against the provider's list first, so one that is unknown or cannot do the job is
 * refused with the reason and nothing changes. A clip in progress is not touched: it
 * carries the model it was started with.
 */
export async function chooseModel(
  deps: VideoDeps,
  role: ModelRole,
  model: string | null,
): Promise<Outcome<VideoModels>> {
  if (model !== null) {
    const described = await describe(deps, role, model);
    if (described === "unreadable") {
      const error = `The list of ${role} models could not be loaded, so the model was not changed. Try again in a minute.`;
      return { ok: false, refusal: { status: 503, error } };
    }
    const problem = problemOf(role, model, described);
    if (problem !== null) return { ok: false, refusal: { status: 400, error: problem } };
  }
  await deps.choices.set(role, model);
  return { ok: true, value: await videoModels(deps) };
}
