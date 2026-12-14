import type { AspectRatio } from "./presets";

/**
 * Pure decisions for the video step: what is sent (PRD V7) and what to do next
 * (V8, V9). Ported from ClipGen (src/lib/orders/video.ts).
 */

export const MAX_VIDEO_ATTEMPTS = 2;
/** V8: an attempt gets ten minutes. */
export const VIDEO_TIMEOUT_MS = 10 * 60 * 1000;
/** After a restart, an attempt still `starting` with no job id after this long was lost. */
export const RESTART_GRACE_MS = 60_000;
/** At most this many video jobs are in flight at once (PRD "Cost and limits"). */
export const MAX_VIDEO_JOBS = 2;
export const LOST_ON_RESTART = "lost on restart";

/** What `clip_attempts.request` records: what was sent, without the image bytes. */
export type VideoRequest = {
  model: string;
  prompt: string;
  duration: number;
  resolution: string;
  aspect_ratio: AspectRatio;
  frame_type: "first_frame";
};

export function buildVideoRequest(input: {
  model: string;
  motionPrompt: string;
  seconds: number;
  resolution: string;
  aspectRatio: AspectRatio;
}): VideoRequest {
  return {
    model: input.model,
    prompt: input.motionPrompt,
    duration: input.seconds,
    resolution: input.resolution,
    aspect_ratio: input.aspectRatio,
    frame_type: "first_frame",
  };
}

export type AttemptStatus = "starting" | "in_progress" | "completed" | "failed";
export type AttemptSnapshot = {
  attemptNo: number;
  status: AttemptStatus;
  providerJobId: string | null;
  startedAt: Date;
};

export type VideoAction =
  /** Insert the attempt row, then submit the job. */
  | { kind: "start"; attemptNo: number }
  /** Ask the provider how the open attempt is doing. */
  | { kind: "poll"; attemptNo: number; jobId: string }
  /** Mark the open attempt failed; the next tick applies the retry rule. */
  | { kind: "expire"; attemptNo: number; error: string }
  /** Nothing to do this tick. */
  | { kind: "wait" }
  /** Both attempts failed: the clip fails. */
  | { kind: "give_up" };

/** The whole video policy for one approved clip, as a function of its attempts. */
export function nextVideoAction(
  attempts: readonly AttemptSnapshot[],
  now: Date,
  config: { timeoutMs?: number; restartGraceMs?: number } = {},
): VideoAction {
  const latest = [...attempts].sort((a, b) => a.attemptNo - b.attemptNo).at(-1);
  if (!latest) return { kind: "start", attemptNo: 1 };

  const timeoutMs = config.timeoutMs ?? VIDEO_TIMEOUT_MS;
  const ageMs = now.getTime() - latest.startedAt.getTime();
  switch (latest.status) {
    case "completed":
      return { kind: "wait" };
    case "failed":
      return latest.attemptNo < MAX_VIDEO_ATTEMPTS
        ? { kind: "start", attemptNo: latest.attemptNo + 1 }
        : { kind: "give_up" };
    case "starting":
      // The step that inserted this row is still submitting, or the server stopped mid-call.
      return ageMs > (config.restartGraceMs ?? RESTART_GRACE_MS)
        ? { kind: "expire", attemptNo: latest.attemptNo, error: LOST_ON_RESTART }
        : { kind: "wait" };
    case "in_progress":
      if (ageMs > timeoutMs) {
        return {
          kind: "expire",
          attemptNo: latest.attemptNo,
          error: `timed out after ${Math.round(timeoutMs / 60_000)} minutes`,
        };
      }
      return latest.providerJobId
        ? { kind: "poll", attemptNo: latest.attemptNo, jobId: latest.providerJobId }
        : { kind: "expire", attemptNo: latest.attemptNo, error: "in progress without a job id" };
  }
}
