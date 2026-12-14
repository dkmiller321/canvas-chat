import type { PictureType } from "./picture";
import type { VideoRequest } from "./policy";
import type { AspectRatio, Preset } from "./presets";

/**
 * The providers the Video module calls. The real ones (OpenRouter) and the scripted
 * mocks both implement these, so the engine, the worker and the routes never know
 * which is running. Ported from ClipGen (src/lib/providers/types.ts).
 */

/** Passed with every call. The mocks read the idea for trigger words; the real providers ignore it. */
export type ClipContext = { id: string; idea: string };

/** A cost the provider reported, in dollars, or null when the reply carried none. */
export type ReportedCost = number | null;

export type Picture = { bytes: Buffer; mimeType: PictureType };

export type TextProvider = {
  /** One reply from the text model, as text. The caller reads and checks it (V3). */
  rewrite(input: {
    clip: ClipContext;
    model: string;
    preset: Preset;
    hasPicture: boolean;
    signal: AbortSignal;
  }): Promise<{ text: string; costUsd: ReportedCost }>;
};

export type StillResult = { bytes: Buffer; mimeType: PictureType; costUsd: ReportedCost };

export type ImageProvider = {
  /** `version` is 1 for a clip's first still. `reference` is the user's own picture (V17). */
  generateStill(input: {
    clip: ClipContext;
    model: string;
    imagePrompt: string;
    aspectRatio: AspectRatio;
    version: number;
    reference: Picture | null;
    signal: AbortSignal;
  }): Promise<StillResult>;
};

export type VideoJobStatus =
  | { status: "in_progress" }
  | { status: "completed"; costUsd: ReportedCost }
  | { status: "failed"; error: string; costUsd: ReportedCost };

export type VideoProvider = {
  startVideo(input: {
    clip: ClipContext;
    attemptNo: number;
    request: VideoRequest;
    still: Picture;
    signal: AbortSignal;
  }): Promise<{ jobId: string }>;
  checkVideo(input: { clip: ClipContext; jobId: string; signal: AbortSignal }): Promise<VideoJobStatus>;
  downloadVideo(input: { clip: ClipContext; jobId: string; signal: AbortSignal }): Promise<Buffer>;
};

export type ModelRole = "image" | "video";

/** One model the provider lists for a role. */
export type ModelEntry = {
  id: string;
  name: string;
  /** List price of one still, or of one clip at the configured length and resolution. Null when unknown. */
  usd: number | null;
  /** Why the app cannot use this model, or null when it can. */
  problem: string | null;
};

export type Catalog = {
  /** Every model the provider lists for a role. Throws when the list cannot be loaded. */
  listModels(role: ModelRole): Promise<ModelEntry[]>;
  /** One model with its list price, or null when the provider does not list it. */
  describeModel(role: ModelRole, id: string): Promise<ModelEntry | null>;
};

export type Providers = { text: TextProvider; image: ImageProvider; video: VideoProvider; catalog: Catalog };
