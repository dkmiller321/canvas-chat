import { z } from "zod";
import { costByKind } from "./cost";
import type { VideoDeps } from "./deps";
import type { Refusal } from "./engine";
import { ASPECT_RATIOS, DEFAULT_ASPECT_RATIO, DEFAULT_PRESET, IDEA_MAX, IDEA_MIN, PRESET_VALUES } from "./presets";
import type { ClipRow } from "./store";

/** The shapes of the video API (docs/E2E_TESTS.md §7.2). */

const IDEA_RULE = `The idea must be ${IDEA_MIN} to ${IDEA_MAX} characters.`;

/** The body of POST /api/video/clips. The idea is trimmed before it is measured (V2). */
export const clipRequest = z.object(
  {
    idea: z.string({ error: IDEA_RULE }).trim().min(IDEA_MIN, IDEA_RULE).max(IDEA_MAX, IDEA_RULE),
    aspectRatio: z
      .enum(ASPECT_RATIOS, { error: `The shape must be one of ${ASPECT_RATIOS.join(", ")}.` })
      .default(DEFAULT_ASPECT_RATIO),
    preset: z
      .enum(PRESET_VALUES, { error: `The camera move must be one of ${PRESET_VALUES.join(", ")}.` })
      .default(DEFAULT_PRESET),
  },
  { error: "Send the idea as a JSON object." },
);

/** The body of POST /api/video/models. A null model sets the role back to its default (V16). */
export const modelRequest = z.object(
  {
    role: z.enum(["image", "video"], { error: "The role must be image or video." }),
    model: z.string({ error: "The model must be a model id, or null for the default." }).trim().min(1).nullable(),
  },
  { error: "Send the role and the model as a JSON object." },
);

export const clipId = z.string().uuid();

/** The answer to a request the engine refused: `{ error }`, with a `code` when the contract names one. */
export const refused = ({ status, error, code }: Refusal) =>
  Response.json(code ? { error, code } : { error }, { status });

const clipUrl = (id: string) => `/api/video/clips/${id}`;
/** Null until a still exists. The version makes the URL change with every new still. */
const stillUrl = (clip: ClipRow) => (clip.stillFile ? `${clipUrl(clip.id)}/still?v=${clip.stillVersion}` : null);
const videoUrl = (clip: ClipRow) =>
  clip.status === "video_ready" && clip.videoFile ? `${clipUrl(clip.id)}/video` : null;

/** One clip of the library. */
export const clipSummary = (clip: ClipRow) => ({
  id: clip.id,
  idea: clip.idea,
  status: clip.status,
  aspectRatio: clip.aspectRatio,
  stillUrl: stillUrl(clip),
  createdAt: clip.createdAt.toISOString(),
});

/** An opened clip, with its attempts and what each step cost, or null. */
export async function clipDetail(deps: VideoDeps, id: string) {
  const clip = await deps.store.getClip(id);
  if (!clip) return null;
  const [attempts, spend] = await Promise.all([deps.store.listAttempts(id), deps.store.spendOf(id)]);
  return {
    id: clip.id,
    idea: clip.idea,
    aspectRatio: clip.aspectRatio,
    preset: clip.preset,
    status: clip.status,
    failedStep: clip.failedStep,
    error: clip.error,
    imagePrompt: clip.imagePrompt,
    motionPrompt: clip.motionPrompt,
    imageModel: clip.imageModel,
    videoModel: clip.videoModel,
    seconds: clip.seconds,
    resolution: clip.resolution,
    hasPicture: clip.hasPicture,
    stillVersion: clip.stillVersion,
    stillUrl: stillUrl(clip),
    videoUrl: videoUrl(clip),
    attempts: attempts.map((a) => ({ attemptNo: a.attemptNo, status: a.status, error: a.error })),
    cost: costByKind(spend),
    createdAt: clip.createdAt.toISOString(),
  };
}

export type ClipSummary = ReturnType<typeof clipSummary>;
export type ClipDetail = NonNullable<Awaited<ReturnType<typeof clipDetail>>>;
