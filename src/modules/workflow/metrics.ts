import { STAGE_NAME, STAGE_NUMBERS, type StageNo } from "./method";
import type { Metrics, MissView } from "./types";

/**
 * The loop metrics of a project (PRD Addendum F, W17). `known` is false while GitHub's
 * facts are missing: whether a loop is closed is then not known, so those counts are null.
 */
export function metricsOf(misses: Pick<MissView, "stage" | "fix" | "state">[], known: boolean): Metrics {
  const closed = misses.filter((miss) => miss.state === "closed");
  const byStage = STAGE_NUMBERS.map((stage) => ({
    stage,
    name: STAGE_NAME[stage],
    misses: misses.filter((miss) => miss.stage === stage).length,
  }));
  // The earliest stage wins a tie: a later one replaces it only with more misses.
  let mostMissed: StageNo | null = null;
  let most = 0;
  for (const entry of byStage) {
    if (entry.misses > most) {
      most = entry.misses;
      mostMissed = entry.stage;
    }
  }
  return {
    misses: misses.length,
    closed: known ? closed.length : null,
    rules: known ? closed.filter((miss) => miss.fix === "rule").length : null,
    tests: known ? closed.filter((miss) => miss.fix === "test").length : null,
    byStage,
    mostMissed,
  };
}
