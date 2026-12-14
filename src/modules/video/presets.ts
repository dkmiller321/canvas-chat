/**
 * Shapes and camera moves (PRD V2). The values and the phrases are fixed by
 * docs/E2E_TESTS.md §7.2 and §7.3. Pure, and safe to import from client components.
 * Ported from ClipGen (src/lib/orders/presets.ts).
 */

export const ASPECT_RATIOS = ["9:16", "16:9", "1:1"] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

/** Why a model that lacks one of the three shapes cannot be used. */
export const missingShapes = (model: string, missing: readonly string[]) =>
  `${model} does not offer the aspect ratio${missing.length > 1 ? "s" : ""} ${missing.join(" and ")}.`;
export const DEFAULT_ASPECT_RATIO: AspectRatio = "9:16";

export const SHAPES: readonly { value: AspectRatio; slug: string; label: string }[] = [
  { value: "9:16", slug: "9x16", label: "Vertical" },
  { value: "16:9", slug: "16x9", label: "Wide" },
  { value: "1:1", slug: "1x1", label: "Square" },
];

export const PRESET_VALUES = ["push-in", "orbit", "handheld", "locked-off"] as const;
export type Preset = (typeof PRESET_VALUES)[number];
export const DEFAULT_PRESET: Preset = "push-in";

export const PRESETS: readonly { value: Preset; label: string; hint: string; phrase: string }[] = [
  {
    value: "push-in",
    label: "Slow push-in",
    hint: "The camera eases toward the subject",
    phrase: "Slow push-in toward the subject.",
  },
  {
    value: "orbit",
    label: "Orbit",
    hint: "The camera circles the subject",
    phrase: "Slow orbit around the subject.",
  },
  {
    value: "handheld",
    label: "Handheld follow",
    hint: "The camera trails the action",
    phrase: "Handheld camera follows the subject.",
  },
  {
    value: "locked-off",
    label: "Locked-off",
    hint: "The camera stays still",
    phrase: "Locked-off camera, only the subject moves.",
  },
];

const presetOf = (preset: Preset) => {
  const found = PRESETS.find((p) => p.value === preset);
  if (!found) throw new Error(`Unknown camera move: ${preset}`);
  return found;
};

export const presetLabel = (preset: Preset) => presetOf(preset).label;

/** V3: the app, not the model, puts the camera move's phrase at the start of the motion prompt. */
export function buildMotionPrompt(preset: Preset, motion: string): string {
  return `${presetOf(preset).phrase} ${motion.trim()}`;
}

export const IDEA_MIN = 3;
export const IDEA_MAX = 300;
