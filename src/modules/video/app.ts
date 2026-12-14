import { eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { settings } from "@/db/schema";
import { env } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import type { ModelChoices, VideoDeps } from "./deps";
import { diskMedia } from "./media";
import { MOCK_DEFAULT_MODELS } from "./mock/providers";
import { providers } from "./providers";
import { dbClips } from "./store";
import type { ModelRole } from "./types";
import { wakeWorker } from "./worker";

/** The engine wired to the app: the database, the disk, the environment and the providers. */

/** V4: a still that takes longer than this ends the clip as failed. */
const STILL_TIMEOUT_MS = 60_000;
/** How often the worker looks at the waiting clips. In mock mode it picks new work up within a second. */
const WORKER_INTERVAL_MS = { mock: 250, real: 1000 };

const CHOICE_KEYS: Record<ModelRole, string> = { image: "video_image_model", video: "video_video_model" };

const dbChoices: ModelChoices = {
  async get(role) {
    const [row] = await db.select().from(settings).where(eq(settings.key, CHOICE_KEYS[role]));
    return row?.value ?? null;
  },
  async set(role, model) {
    const key = CHOICE_KEYS[role];
    if (model === null) await db.delete(settings).where(eq(settings.key, key));
    else {
      await db
        .insert(settings)
        .values({ key, value: model })
        .onConflictDoUpdate({ target: settings.key, set: { value: model } });
    }
  },
};

/** Test reset: both roles go back to their defaults. */
export async function clearChoices() {
  await db.delete(settings).where(inArray(settings.key, Object.values(CHOICE_KEYS)));
}

export function videoApp(): VideoDeps {
  const e = env();
  const deps: VideoDeps = {
    store: dbClips,
    media: diskMedia,
    providers: providers(),
    choices: dbChoices,
    // The mock models are in use with MOCK_LLM=1, whatever `.env` names.
    defaults: e.mockLlm ? MOCK_DEFAULT_MODELS : { image: e.imageModel || null, video: e.videoModel || null },
    taskModel: async () => (await getSettings()).taskModel,
    clip: { seconds: e.clipSeconds, resolution: e.clipResolution },
    capUsd: e.videoDailyCapUsd,
    now: () => new Date(),
    stillTimeoutMs: STILL_TIMEOUT_MS,
    wake: () => wakeWorker(deps, e.mockLlm ? WORKER_INTERVAL_MS.mock : WORKER_INTERVAL_MS.real),
  };
  return deps;
}
