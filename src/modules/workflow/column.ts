import type { StageNo } from "./method";
import type { MissView, StageView } from "./types";

/**
 * The column a card is in (PRD Addendum F): how far the work has got. It does not say
 * the earlier gates passed; each gate is on the card.
 */
export function columnOf(feature: {
  stages: StageView[];
  merged: boolean;
  misses: Pick<MissView, "state">[];
}): StageNo {
  // Merged work is being maintained, unless one of its misses still has no merged fix.
  if (feature.merged) return feature.misses.some((miss) => miss.state === "open") ? 7 : 8;
  // Otherwise the furthest of stages 1 to 6 with a sign of the feature's own. Stage 2's
  // state is the project's, so only an event of the feature counts there. A miss moves
  // nothing: stage 7 is not looked at.
  for (const stage of [6, 5, 4, 3, 2, 1] as const) {
    const view = feature.stages[stage - 1];
    if (!view) continue;
    if (view.reported || (stage !== 2 && view.state !== "not_started")) return stage;
  }
  return 1;
}

/** How many of a feature's gates failed, and how many wait on the owner. */
export const attentionOf = (stages: StageView[]) => ({
  failed: stages.filter((s) => s.state === "failed").length,
  waiting: stages.filter((s) => s.state === "waiting").length,
});
