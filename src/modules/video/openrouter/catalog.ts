import type { Catalog, ModelEntry, ModelRole } from "../types";
import { type OpenRouterConfig, openRouterJson } from "./client";
import { checkImageModel, imageUnitPrice, type ListedImageModel, parseImagePricing } from "./image";
import { checkVideoModel, type ListedVideoModel, videoPerSecond } from "./video";

/**
 * The models OpenRouter lists for stills and video, with what the app needs to know
 * about each: whether it can do the job, and its list price (PRD "Models"). Reads the
 * two public lists and, for an image model's price, that model's endpoint listing. No
 * key is sent for any of them, and nothing here costs money.
 */

const TIMEOUT_MS = 20_000;
/** The lists change rarely; a visit to the page should not fetch them more than once. */
const LIST_CACHE_MS = 600_000;
/** A price needs one request for each image model, so it is kept longer. */
const PRICE_CACHE_MS = 3_600_000;
const PRICE_REQUESTS_AT_ONCE = 6;

const LIST_PATHS: Record<ModelRole, string> = { image: "/images/models", video: "/videos/models" };

const nameOf = (entry: { id?: unknown; name?: unknown }) =>
  typeof entry.name === "string" && entry.name !== "" ? entry.name : String(entry.id);

/** One entry of the video list, as the app shows it. The price is for one clip. */
export function describeVideoModel(entry: ListedVideoModel, clip: { seconds: number; resolution: string }): ModelEntry {
  const { problem, muteAudio } = checkVideoModel(entry, clip);
  const perSecond = videoPerSecond(entry.pricing_skus, clip.resolution, muteAudio);
  return {
    id: String(entry.id),
    name: nameOf(entry),
    usd: perSecond === null ? null : perSecond * clip.seconds,
    problem,
  };
}

export type OpenRouterCatalog = Catalog & {
  /** The resolution tier to ask an image model for, or null when it takes none or the list cannot be read. */
  resolutionFor(model: string): Promise<string | null>;
  /** Whether a video model makes sound unless told not to. False when the list cannot be read. */
  muteAudioFor(model: string): Promise<boolean>;
};

export function createOpenRouterCatalog(
  config: OpenRouterConfig & { clipSeconds: number; clipResolution: string; now?: () => number },
): OpenRouterCatalog {
  const now = config.now ?? Date.now;
  const clip = { seconds: config.clipSeconds, resolution: config.clipResolution };
  const cache = new Map<string, { at: number; body: Promise<unknown> }>();

  /** A public GET, shared by callers that ask at the same moment. A failed one is not kept. */
  function publicJson(path: string, keepMs: number): Promise<unknown> {
    const hit = cache.get(path);
    if (hit && now() - hit.at < keepMs) return hit.body;
    const body = openRouterJson(config, { method: "GET", path, timeoutMs: TIMEOUT_MS, anonymous: true });
    cache.set(path, { at: now(), body });
    body.catch(() => cache.delete(path));
    return body;
  }

  async function listed<T extends { id?: unknown }>(role: ModelRole): Promise<T[]> {
    const data = ((await publicJson(LIST_PATHS[role], LIST_CACHE_MS)) as { data?: T[] } | null)?.data ?? [];
    return data.filter((entry) => typeof entry.id === "string" && entry.id !== "");
  }

  const findImage = async (id: string) => (await listed<ListedImageModel>("image")).find((e) => e.id === id) ?? null;
  const findVideo = async (id: string) => (await listed<ListedVideoModel>("video")).find((e) => e.id === id) ?? null;

  /** The list price of one still. Null when the model has none, or its listing cannot be read. */
  async function imagePrice(id: string, resolution: string | null): Promise<number | null> {
    const body = await publicJson(`/images/models/${id}/endpoints`, PRICE_CACHE_MS).catch(() => null);
    return imageUnitPrice(parseImagePricing(body), resolution);
  }

  async function describeImage(entry: ListedImageModel, priced: boolean): Promise<ModelEntry> {
    const id = String(entry.id);
    const { problem, resolution } = checkImageModel(entry);
    return { id, name: nameOf(entry), usd: priced ? await imagePrice(id, resolution) : null, problem };
  }

  return {
    async listModels(role) {
      if (role === "video") return (await listed<ListedVideoModel>("video")).map((e) => describeVideoModel(e, clip));
      // Only a model that can be chosen needs a price, a few requests at a time.
      const entries = await listed<ListedImageModel>("image");
      const described: ModelEntry[] = [];
      for (let i = 0; i < entries.length; i += PRICE_REQUESTS_AT_ONCE) {
        const batch = entries.slice(i, i + PRICE_REQUESTS_AT_ONCE);
        described.push(...(await Promise.all(batch.map((e) => describeImage(e, checkImageModel(e).problem === null)))));
      }
      return described;
    },
    async describeModel(role, id) {
      if (role === "video") {
        const entry = await findVideo(id);
        return entry ? describeVideoModel(entry, clip) : null;
      }
      const entry = await findImage(id);
      return entry ? describeImage(entry, true) : null;
    },
    async resolutionFor(model) {
      const entry = await findImage(model).catch(() => null);
      return entry ? checkImageModel(entry).resolution : null;
    },
    async muteAudioFor(model) {
      const entry = await findVideo(model).catch(() => null);
      return entry ? checkVideoModel(entry, clip).muteAudio : false;
    },
  };
}
