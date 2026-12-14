import { randomUUID } from "node:crypto";
import { fitsUnderCap, formatUsd, resolveCost, type SpendKind } from "./cost";
import type { VideoDeps } from "./deps";
import { mediaName } from "./media";
import { videoStatus, type VideoStatus } from "./models";
import { pictureExtension, sniffPictureType } from "./picture";
import { buildVideoRequest, MAX_VIDEO_JOBS, nextVideoAction, type VideoRequest } from "./policy";
import { buildMotionPrompt, type AspectRatio, type Preset } from "./presets";
import { readRewrite } from "./rewrite";
import type { ClipRow, ClipStatus, FailedStep } from "./store";
import type { ModelRole, Picture, StillResult } from "./types";

/**
 * How a clip is made (PRD Addendum D): what a request may start, and the steps the
 * worker takes. Everything it touches comes in through `deps`. Adapted from ClipGen's
 * worker (src/lib/worker/still.ts and video.ts), with the pay step replaced by Animate.
 */

// --- What a request may start ---

export type Refusal = {
  status: 400 | 404 | 409 | 429 | 503;
  error: string;
  code?: "state" | "cap" | "not_ready";
};
export type Outcome<T> = { ok: true; value: T } | { ok: false; refusal: Refusal };

const done = <T>(value: T): Outcome<T> => ({ ok: true, value });
const refuse = (status: Refusal["status"], error: string, code?: Refusal["code"]): Outcome<never> => ({
  ok: false,
  refusal: { status, error, ...(code ? { code } : {}) },
});

const STATE_WORDS: Record<ClipStatus, string> = {
  still_pending: "its still is being made",
  still_ready: "its still is ready",
  video_pending: "its video is being made",
  video_ready: "its video is finished",
  failed: "it has failed",
};

const noClip = () => refuse(404, "There is no clip with this id.");
const wrongState = (clip: ClipRow) =>
  refuse(409, `This cannot be done to a clip when ${STATE_WORDS[clip.status]}.`, "state");
const notReady = (status: VideoStatus) => refuse(503, status.problems.join(" "), "not_ready");
const overCap = (what: string, { spend }: VideoStatus) =>
  refuse(
    429,
    `${what} would pass the spending cap of ${formatUsd(spend.cap)} for 24 hours (${formatUsd(spend.last24h)} spent).`,
    "cap",
  );

export type ClipInput = { idea: string; aspectRatio: AspectRatio; preset: Preset; picture?: Picture };

/** A new clip, waiting for its prompts and its still (V2 to V4). */
export async function createClip(deps: VideoDeps, input: ClipInput): Promise<Outcome<{ id: string }>> {
  const status = await videoStatus(deps);
  if (!status.ready || !status.models.image) return notReady(status);
  if (!fitsUnderCap(status.spend.last24h, status.estimates.still, status.spend.cap)) return overCap("A still", status);

  // The picture is stored under the clip's id, so the id is made here and not by the database.
  const stored = input.picture ? await storePicture(deps, input.picture) : {};
  const clip = await deps.store.insertClip({
    ...stored,
    idea: input.idea,
    aspectRatio: input.aspectRatio,
    preset: input.preset,
    imageModel: status.models.image,
    seconds: deps.clip.seconds,
    resolution: deps.clip.resolution,
  });
  deps.wake();
  return done({ id: clip.id });
}

async function storePicture(deps: VideoDeps, picture: Picture) {
  const id = randomUUID();
  const pictureFile = mediaName(id, "picture", pictureExtension(picture.mimeType));
  await deps.media.write(pictureFile, picture.bytes);
  return { id, pictureFile };
}

/** "Try another still" (V5): a new still from the same prompts, on the image model now in use. */
export async function regenerateStill(deps: VideoDeps, id: string): Promise<Outcome<null>> {
  const clip = await deps.store.getClip(id);
  if (!clip) return noClip();
  if (clip.status !== "still_ready") return wrongState(clip);
  const status = await videoStatus(deps);
  if (!status.ready || !status.models.image) return notReady(status);
  if (!fitsUnderCap(status.spend.last24h, status.estimates.still, status.spend.cap)) return overCap("A still", status);
  // Of two requests at the same moment, one finds the clip no longer `still_ready`.
  if (!(await deps.store.requestStill(id, status.models.image))) return wrongState(clip);
  deps.wake();
  return done(null);
}

/** Animate (V7): the only way a video job is ever started. */
export async function animateClip(deps: VideoDeps, id: string): Promise<Outcome<null>> {
  const clip = await deps.store.getClip(id);
  if (!clip) return noClip();
  if (clip.status !== "still_ready") return wrongState(clip);
  const status = await videoStatus(deps);
  if (!status.ready || !status.models.video) return notReady(status);
  if (!fitsUnderCap(status.spend.last24h, status.estimates.clip, status.spend.cap)) return overCap("This clip", status);
  if (!(await deps.store.approve(id, status.models.video))) return wrongState(clip);
  deps.wake();
  return done(null);
}

/** Deletes a clip and its files (V11). Refused while a step is running. */
export async function deleteClip(deps: VideoDeps, id: string): Promise<Outcome<null>> {
  const removed = await deps.store.deleteClip(id);
  if (removed === "missing") return noClip();
  if (removed === "busy") return refuse(409, "A clip cannot be deleted while a step is running.", "state");
  for (const file of [removed.stillFile, removed.videoFile, removed.pictureFile]) {
    if (file) await deps.media.remove(file);
  }
  return done(null);
}

// --- The worker's steps ---

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const contextOf = (clip: ClipRow) => ({ id: clip.id, idea: clip.idea });

/** The list price of one still or one clip. Null when there is none, or the list cannot be loaded. */
const listPrice = (deps: VideoDeps, role: ModelRole, model: string) =>
  deps.providers.catalog.describeModel(role, model).then(
    (entry) => entry?.usd ?? null,
    () => null,
  );

/** V12: one spend row for a billed call. Nothing is recorded for a call with no cost and no list price. */
async function recordSpend(
  deps: VideoDeps,
  clipId: string,
  kind: SpendKind,
  model: string,
  reportedUsd: number | null,
  listUsd: number | null,
) {
  const cost = resolveCost(reportedUsd, listUsd);
  if (cost) await deps.store.addSpend({ clipId, kind, model, cost });
}

/** V3: one task-model call, asked again once when its reply cannot be read. Every call is paid for. */
async function writePrompts(deps: VideoDeps, clip: ClipRow, signal: AbortSignal) {
  const model = await deps.taskModel();
  let reason = "";
  for (let call = 1; call <= 2; call += 1) {
    const reply = await deps.providers.text.rewrite({
      clip: contextOf(clip),
      model,
      preset: clip.preset,
      hasPicture: clip.hasPicture,
      signal,
    });
    await recordSpend(deps, clip.id, "text", model, reply.costUsd, null);
    const read = readRewrite(reply.text);
    if (!("unreadable" in read)) return read;
    reason = read.unreadable;
  }
  throw new Error(`The prompts could not be written: ${reason}, twice.`);
}

async function loadPicture(deps: VideoDeps, file: string | null, what: string): Promise<Picture | null> {
  if (!file) return null;
  const bytes = await deps.media.read(file);
  const mimeType = bytes ? sniffPictureType(bytes) : null;
  if (!bytes || !mimeType) throw new Error(`${what} is missing or unreadable`);
  return { bytes, mimeType };
}

const TIMED_OUT = Symbol("timed out");

/** The work's result, or TIMED_OUT after `ms`. The work itself keeps running. */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** V4, V5: one still, from the clip's image prompt and its picture, if it has one. */
async function makeStill(deps: VideoDeps, clip: ClipRow, imagePrompt: string, signal: AbortSignal) {
  const version = clip.stillVersion + 1;
  const call = deps.providers.image.generateStill({
    clip: contextOf(clip),
    model: clip.imageModel,
    imagePrompt,
    aspectRatio: clip.aspectRatio,
    version,
    reference: await loadPicture(deps, clip.pictureFile, "The clip's picture"),
    signal,
  });
  const bill = async (still: StillResult) =>
    recordSpend(
      deps,
      clip.id,
      "image",
      clip.imageModel,
      still.costUsd,
      await listPrice(deps, "image", clip.imageModel),
    );

  const still = await withTimeout(call, deps.stillTimeoutMs);
  if (still === TIMED_OUT) {
    // The call goes on and is paid for. Its picture is no longer wanted.
    void call
      .then(bill, () => undefined)
      .catch((error: unknown) => console.error(`[video] clip ${clip.id}: a late still was not recorded:`, error));
    throw new Error(`The still took longer than ${Math.round(deps.stillTimeoutMs / 1000)} seconds.`);
  }
  await bill(still);

  const file = mediaName(clip.id, "still", pictureExtension(still.mimeType));
  await deps.media.write(file, still.bytes);
  if (await deps.store.completeStill(clip.id, version, file)) {
    if (clip.stillFile) await deps.media.remove(clip.stillFile);
  } else {
    await deps.media.remove(file); // The clip moved on while this still was being made.
  }
}

/**
 * The `still_pending` step: the prompts (the first time only), then the still. A
 * failure ends the clip as failed, with the step and the provider's reason (V15).
 */
export async function stillStep(deps: VideoDeps, clip: ClipRow, signal: AbortSignal): Promise<void> {
  let step: FailedStep = "prompts";
  try {
    let imagePrompt = clip.imagePrompt;
    if (imagePrompt === null) {
      const prompts = await writePrompts(deps, clip, signal);
      imagePrompt = prompts.imagePrompt;
      const motionPrompt = buildMotionPrompt(clip.preset, prompts.motion);
      if (!(await deps.store.storePrompts(clip.id, imagePrompt, motionPrompt))) return;
    }
    step = "still";
    await makeStill(deps, clip, imagePrompt, signal);
  } catch (error) {
    // A stopped worker's work is discarded, as it is when the server stops.
    if (signal.aborted) return;
    await deps.store.failClip(clip.id, "still_pending", step, messageOf(error));
  }
}

/**
 * Records a new attempt before anything is sent, so that one attempt is one job (V9).
 * Returns what will be sent, or null when the attempt is not this caller's to start.
 */
async function prepareAttempt(deps: VideoDeps, clip: ClipRow, attemptNo: number): Promise<VideoRequest | null> {
  if (!clip.videoModel || !clip.motionPrompt || !clip.stillFile) {
    // Not reachable through the app's own steps, but an approved clip must never be left waiting.
    await deps.store.failClip(clip.id, "video_pending", "video", "The clip has no still or no motion prompt.");
    return null;
  }
  const request = buildVideoRequest({
    model: clip.videoModel,
    motionPrompt: clip.motionPrompt,
    seconds: clip.seconds,
    resolution: clip.resolution,
    aspectRatio: clip.aspectRatio,
  });
  return (await deps.store.insertAttempt(clip.id, attemptNo, request)) ? request : null;
}

/** V7: submits the one image-to-video job of an attempt. */
async function submitAttempt(
  deps: VideoDeps,
  clip: ClipRow,
  attemptNo: number,
  request: VideoRequest,
  signal: AbortSignal,
) {
  try {
    const still = await loadPicture(deps, clip.stillFile, "The still");
    if (!still) throw new Error("The still is missing or unreadable");
    const { jobId } = await deps.providers.video.startVideo({
      clip: contextOf(clip),
      attemptNo,
      request,
      still,
      signal,
    });
    await deps.store.markAttemptStarted(clip.id, attemptNo, jobId);
  } catch (error) {
    if (signal.aborted) return;
    await deps.store.failAttempt(clip.id, attemptNo, messageOf(error));
  }
}

/** V8: asks the provider how the job is doing, and saves the clip when it is done. */
async function pollAttempt(deps: VideoDeps, clip: ClipRow, attemptNo: number, jobId: string, signal: AbortSignal) {
  const context = contextOf(clip);
  const model = clip.videoModel ?? "";
  const job = await deps.providers.video.checkVideo({ clip: context, jobId, signal }).catch((error: unknown) => {
    // A poll that fails says nothing about the job. It is asked again; the attempt's timeout bounds this.
    if (!signal.aborted) console.error(`[video] clip ${clip.id}: could not check job ${jobId}: ${messageOf(error)}`);
    return null;
  });
  if (!job || job.status === "in_progress") return;

  if (job.status === "failed") {
    await deps.store.failAttempt(clip.id, attemptNo, job.error);
    // A failed attempt is recorded only when the provider says it charged for it.
    if (job.costUsd !== null && job.costUsd > 0) {
      await deps.store.addSpend({
        clipId: clip.id,
        kind: "video",
        model,
        cost: { usd: job.costUsd, source: "reported" },
      });
    }
    return;
  }

  // Completed: the job is paid for from here on, whatever happens to the download.
  const cost = resolveCost(job.costUsd, await listPrice(deps, "video", model));
  const spend = cost ? { clipId: clip.id, kind: "video" as const, model, cost } : null;
  try {
    const file = mediaName(clip.id, "video", "mp4");
    await deps.media.write(file, await deps.providers.video.downloadVideo({ clip: context, jobId, signal }));
    if (!(await deps.store.completeVideo(clip.id, attemptNo, file, spend))) await deps.media.remove(file);
  } catch (error) {
    if (signal.aborted) return;
    await deps.store.failAttempt(clip.id, attemptNo, `the clip could not be saved: ${messageOf(error)}`);
    if (spend) await deps.store.addSpend(spend);
  }
}

/** What the worker keeps in memory: the steps that are running, by clip, and its off switch. */
export type WorkerState = { running: Map<string, Promise<void>>; signal: AbortSignal };

/** Runs a step in the background. A clip has one step at a time. */
function launch(state: WorkerState, clipId: string, step: Promise<void>) {
  const tracked = step
    .catch((error: unknown) => console.error(`[video] clip ${clipId}: a step failed: ${messageOf(error)}`))
    .finally(() => {
      if (state.running.get(clipId) === tracked) state.running.delete(clipId);
    });
  state.running.set(clipId, tracked);
}

/**
 * One pass of the worker: reads the clips that are waiting and moves each one a step
 * on. Video jobs are started here, one clip after another in the order they were
 * approved, so no more than MAX_VIDEO_JOBS are ever in flight. Returns how many clips
 * are waiting.
 */
export async function advance(deps: VideoDeps, state: WorkerState): Promise<number> {
  const pending = await deps.store.listPending();
  let open = await deps.store.countOpenAttempts();
  for (const clip of pending) {
    if (state.signal.aborted) break;
    if (state.running.has(clip.id)) continue;
    if (clip.status === "still_pending") {
      launch(state, clip.id, stillStep(deps, clip, state.signal));
      continue;
    }

    const attempts = await deps.store.listAttempts(clip.id);
    const action = nextVideoAction(attempts, deps.now());
    if (action.kind === "start") {
      if (open >= MAX_VIDEO_JOBS) continue; // The clip waits in line.
      const request = await prepareAttempt(deps, clip, action.attemptNo);
      if (!request) continue;
      open += 1;
      launch(state, clip.id, submitAttempt(deps, clip, action.attemptNo, request, state.signal));
    } else if (action.kind === "poll") {
      launch(state, clip.id, pollAttempt(deps, clip, action.attemptNo, action.jobId, state.signal));
    } else if (action.kind === "expire") {
      await deps.store.failAttempt(clip.id, action.attemptNo, action.error);
    } else if (action.kind === "give_up") {
      const reason = attempts.at(-1)?.error ?? "The video could not be made.";
      await deps.store.failClip(clip.id, "video_pending", "video", reason);
    }
  }
  return pending.length;
}
