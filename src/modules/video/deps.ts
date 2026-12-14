import type { MediaStore } from "./media";
import type { ClipStore } from "./store";
import type { ModelRole, Providers } from "./types";

/** The saved model choices: two rows in `settings` (PRD "Models"). */
export type ModelChoices = {
  get(role: ModelRole): Promise<string | null>;
  /** Null clears the choice, so the role goes back to its default. */
  set(role: ModelRole, model: string | null): Promise<void>;
};

/**
 * Everything the video engine uses from outside itself. The app builds one from the
 * database, the disk and the environment (`app.ts`); unit tests build one in memory.
 */
export type VideoDeps = {
  store: ClipStore;
  media: MediaStore;
  providers: Providers;
  choices: ModelChoices;
  /** The model of each role until one is chosen on the page: from `.env`, or the mock's own. */
  defaults: Record<ModelRole, string | null>;
  /** The text model: the task model from Settings. */
  taskModel: () => Promise<string>;
  /** CLIP_SECONDS and CLIP_RESOLUTION. */
  clip: { seconds: number; resolution: string };
  /** VIDEO_DAILY_CAP_USD. */
  capUsd: number;
  now: () => Date;
  /** V4: a still that takes longer than this ends the clip as failed. */
  stillTimeoutMs: number;
  /** Tells the worker that a clip is waiting for it. */
  wake: () => void;
};
