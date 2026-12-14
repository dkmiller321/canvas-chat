import type { VideoRequest } from "../policy";
import { ASPECT_RATIOS } from "../presets";
import type { Picture, VideoJobStatus, VideoProvider } from "../types";
import {
  errorMessage,
  type OpenRouterConfig,
  OpenRouterError,
  openRouterBytes,
  openRouterJson,
  reportedCost,
  toDataUrl,
} from "./client";

/**
 * Image-to-video: submit to POST /api/v1/videos, poll GET /api/v1/videos/{id}, then
 * download GET /api/v1/videos/{id}/content. The shapes follow OpenRouter's video
 * generation guide, and are the ones ClipGen proved on real runs (its
 * src/lib/providers/openrouter/video.ts).
 */

// Well under the worker's 60-second "lost on restart" rule, so a slow submit is never orphaned.
const SUBMIT_TIMEOUT_MS = 45_000;
const POLL_TIMEOUT_MS = 20_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
/** The worker asks every tick; the provider is asked far less often. */
export const MIN_POLL_INTERVAL_MS = 10_000;
const STALE_POLL_ENTRY_MS = 3_600_000;

/** The first frame travels as a base64 data URL, so nothing has to be publicly hosted. */
export function buildVideoBody(request: VideoRequest, still: Picture, options: { muteAudio: boolean }) {
  return {
    model: request.model,
    prompt: request.prompt,
    duration: request.duration,
    resolution: request.resolution,
    aspect_ratio: request.aspect_ratio,
    frame_images: [{ type: "image_url", image_url: { url: toDataUrl(still) }, frame_type: request.frame_type }],
    // Audio is not requested. Models that can generate it do so by default, so it is switched off.
    ...(options.muteAudio ? { generate_audio: false } : {}),
  };
}

/** Reads the 202 reply `{ id, polling_url, status }`. */
export function parseSubmitResponse(body: unknown): { jobId: string } {
  const id = (body as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || id === "") {
    throw new OpenRouterError(202, errorMessage(body, "the video job was accepted without an id"));
  }
  return { jobId: id };
}

/** The job's own words for why it ended without a video. */
const ENDED: Record<string, string> = {
  failed: "the provider reported a failure",
  cancelled: "the video job was cancelled",
  expired: "the video job expired",
};

/**
 * Reads a poll reply. `pending` and `in_progress` both mean "keep waiting"; so does any
 * status this code does not know, because the attempt's timeout is the safe way out.
 */
export function parsePollResponse(body: unknown): VideoJobStatus {
  const status = (body as { status?: unknown } | null)?.status;
  if (status === "completed") return { status: "completed", costUsd: reportedCost(body) };
  if (typeof status === "string" && status in ENDED) {
    return { status: "failed", error: errorMessage(body, ENDED[status] ?? status), costUsd: reportedCost(body) };
  }
  return { status: "in_progress" };
}

export type ListedVideoModel = {
  id?: unknown;
  name?: unknown;
  supported_resolutions?: string[] | null;
  supported_aspect_ratios?: string[] | null;
  supported_durations?: number[] | null;
  supported_frame_images?: string[] | null;
  generate_audio?: boolean | null;
  pricing_skus?: Record<string, unknown> | null;
};

/**
 * Checks one entry of GET /api/v1/videos/models against what a clip needs: a
 * first-frame image, the configured length and resolution, and all three shapes
 * (PRD "Models"). `muteAudio` says the model makes sound unless told not to.
 */
export function checkVideoModel(
  entry: ListedVideoModel,
  wanted: { seconds: number; resolution: string },
): { problem: string | null; muteAudio: boolean } {
  const id = String(entry.id);
  const problems: string[] = [];
  if (!entry.supported_frame_images?.includes("first_frame")) {
    problems.push(`${id} takes no first-frame image, so it cannot animate a still.`);
  }
  if (entry.supported_durations && !entry.supported_durations.includes(wanted.seconds)) {
    problems.push(
      `${id} does not offer ${wanted.seconds}-second clips (it offers ${entry.supported_durations.join(", ")}).`,
    );
  }
  if (entry.supported_resolutions && !entry.supported_resolutions.includes(wanted.resolution)) {
    problems.push(`${id} does not offer ${wanted.resolution} (it offers ${entry.supported_resolutions.join(", ")}).`);
  }
  const ratios = entry.supported_aspect_ratios;
  if (ratios) {
    const missing = ASPECT_RATIOS.filter((ratio) => !ratios.includes(ratio));
    if (missing.length > 0) problems.push(`${id} does not offer the aspect ratio ${missing.join(", ")}.`);
  }
  return { problem: problems.length > 0 ? problems.join(" ") : null, muteAudio: entry.generate_audio === true };
}

const amount = (value: unknown): number | null => {
  const number = typeof value === "string" || typeof value === "number" ? Number(value) : Number.NaN;
  return Number.isFinite(number) && number >= 0 ? number : null;
};

/**
 * The list price of one second of video at a resolution, in dollars, from a model's
 * `pricing_skus`. The keys differ between providers: dollars per second
 * (`duration_seconds`), with or without audio, or cents per second; each may carry a
 * resolution suffix, and the plain key is the price where there is none. A model
 * priced another way (by token, for example) has no such figure.
 */
export function videoPerSecond(
  skus: Record<string, unknown> | null | undefined,
  resolution: string,
  muteAudio: boolean,
): number | null {
  if (!skus) return null;
  const tier = resolution.toLowerCase();
  const dollars = [
    // Audio is switched off where the model makes it, so that price comes first.
    ...(muteAudio ? ["duration_seconds_without_audio"] : []),
    "duration_seconds",
    "duration_seconds_with_audio",
  ];
  const cents = ["cents_per_video_output_second", "cents_per_second_output"];
  for (const [keys, scale] of [
    [dollars, 1],
    [cents, 0.01],
  ] as const) {
    for (const key of keys) {
      const price = amount(skus[`${key}_${tier}`]) ?? amount(skus[key]);
      if (price !== null) return price * scale;
    }
  }
  return null;
}

export function createOpenRouterVideo(
  config: OpenRouterConfig & { muteAudioFor: (model: string) => Promise<boolean>; now?: () => number },
): VideoProvider {
  const now = config.now ?? Date.now;
  const lastPolledAt = new Map<string, number>();

  return {
    async startVideo({ request, still, signal }) {
      const muteAudio = await config.muteAudioFor(request.model);
      const body = await openRouterJson(config, {
        method: "POST",
        path: "/videos",
        body: buildVideoBody(request, still, { muteAudio }),
        timeoutMs: SUBMIT_TIMEOUT_MS,
        signal,
      });
      return parseSubmitResponse(body);
    },
    async checkVideo({ jobId, signal }) {
      const last = lastPolledAt.get(jobId);
      if (last !== undefined && now() - last < MIN_POLL_INTERVAL_MS) return { status: "in_progress" };
      lastPolledAt.set(jobId, now());
      // Jobs that timed out are never polled again; drop their entries once they are stale.
      for (const [id, at] of lastPolledAt) {
        if (now() - at > STALE_POLL_ENTRY_MS) lastPolledAt.delete(id);
      }

      const body = await openRouterJson(config, {
        method: "GET",
        path: `/videos/${encodeURIComponent(jobId)}`,
        timeoutMs: POLL_TIMEOUT_MS,
        signal,
      });
      const status = parsePollResponse(body);
      if (status.status !== "in_progress") lastPolledAt.delete(jobId);
      return status;
    },
    async downloadVideo({ jobId, signal }) {
      const bytes = await openRouterBytes(config, {
        method: "GET",
        path: `/videos/${encodeURIComponent(jobId)}/content?index=0`,
        timeoutMs: DOWNLOAD_TIMEOUT_MS,
        signal,
      });
      if (bytes.length === 0) throw new OpenRouterError(200, "the video download was empty");
      return bytes;
    },
  };
}
