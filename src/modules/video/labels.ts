import { formatUsd } from "./cost";
import { PRESETS, SHAPES, type AspectRatio, type Preset } from "./presets";
import type { ClipStatus, FailedStep } from "./store";

/** The words the Video page uses for a clip. Pure, and safe to import from client components. */

/** A clip's state in a few words, as the library shows it. */
export const STATUS_LABEL: Record<ClipStatus, string> = {
  still_pending: "Making the still",
  still_ready: "Still ready",
  video_pending: "Making the video",
  video_ready: "Clip ready",
  failed: "Failed",
};

const STEP_LABEL: Record<FailedStep, string> = {
  prompts: "The prompts could not be written.",
  still: "The still could not be made.",
  video: "The video could not be made.",
};

export const failureHeading = (step: FailedStep | null) => (step ? STEP_LABEL[step] : "The clip failed.");

type StatusInput = {
  status: ClipStatus;
  imagePrompt: string | null;
  stillVersion: number;
  attempts: readonly { status: string }[];
};

/** A clip's state as a sentence: what is happening, and what the user can do next. */
export function statusSentence(clip: StatusInput): string {
  switch (clip.status) {
    case "still_pending":
      if (clip.stillVersion > 0) return "Making another still.";
      return clip.imagePrompt === null ? "Writing the prompts." : "Making the still.";
    case "still_ready":
      return "The still is ready. Animate it, or try another.";
    case "video_pending":
      if (clip.attempts.length === 0) return "Starting the video. Two are made at a time, so it may wait for its turn.";
      if (clip.attempts.length > 1) return "The first attempt failed. Making the video again.";
      return "Making the video. It carries on if you leave this page.";
    case "video_ready":
      return "The clip is ready.";
    case "failed":
      return "The clip failed.";
  }
}

export const isPending = (status: ClipStatus) => status === "still_pending" || status === "video_pending";

export const shapeLabel = (ratio: AspectRatio) => SHAPES.find((s) => s.value === ratio)?.label ?? ratio;
export const moveLabel = (preset: Preset) => PRESETS.find((p) => p.value === preset)?.label ?? preset;

/** "9:16" as a CSS `aspect-ratio`. */
export const aspectCss = (ratio: AspectRatio) => ratio.replace(":", " / ");

/**
 * The size of the frame a clip is shown in: its own shape, as large as fits the column
 * and 70% of the window's height. A width and a maximum height together would not keep the shape.
 */
export function frameCss(ratio: AspectRatio) {
  const [w, h] = ratio.split(":");
  return { aspectRatio: `${w} / ${h}`, width: `min(100%, calc(70vh * ${w} / ${h}))` };
}

/** Dollars with two decimals. An amount under half a cent is not shown as nothing. */
export const showUsd = (usd: number) => (usd > 0 && usd < 0.005 ? "under $0.01" : formatUsd(usd));
