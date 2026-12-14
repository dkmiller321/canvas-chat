import type { AttemptResult } from "./attempt";
import { EDIT_GROUPS, groupOfCase, type GroupId } from "./case";

/** The part of a stored result the summary needs. */
export type ResultRow = Pick<AttemptResult, "outcome" | "firstTry" | "durationMs" | "cost"> & {
  model: string;
  caseId: string;
};
export type GroupSummary = {
  group: string;
  passed: number;
  failed: number;
  notRun: number;
  /** Passes that needed no retry (M12): a number for the edit groups, null for the others. */
  firstTry: number | null;
};
export type ModelSummary = { model: string; cost: number; medianMs: number; groups: GroupSummary[] };

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

/**
 * One run's results, per model and group (M10). It reads nothing but that run's
 * own rows: a result's group comes from its case id, never from today's suite,
 * so runs of different suite versions cannot leak into each other (M14).
 */
export function summarize(models: string[], groups: string[], rows: ResultRow[]): ModelSummary[] {
  return models.map((model) => {
    const mine = rows.filter((r) => r.model === model);
    return {
      model,
      cost: mine.reduce((sum, r) => sum + r.cost, 0),
      // Attempts that never ran have no time worth counting.
      medianMs: median(mine.filter((r) => r.outcome !== "not_run").map((r) => r.durationMs)),
      groups: groups.map((group) => {
        const inGroup = mine.filter((r) => groupOfCase(r.caseId) === group);
        const passes = inGroup.filter((r) => r.outcome === "pass");
        return {
          group,
          passed: passes.length,
          failed: inGroup.filter((r) => r.outcome === "fail").length,
          notRun: inGroup.filter((r) => r.outcome === "not_run").length,
          firstTry: EDIT_GROUPS.includes(group as GroupId) ? passes.filter((r) => r.firstTry).length : null,
        };
      }),
    };
  });
}
