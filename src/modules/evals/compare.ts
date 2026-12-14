import type { ModelSummary } from "./summary";

/** One model's results over every group of a run. */
export type Totals = { passed: number; failed: number; notRun: number; cost: number; medianMs: number };

export function totalsOf(summary: ModelSummary): Totals {
  const sum = (key: "passed" | "failed" | "notRun") => summary.groups.reduce((n, g) => n + g[key], 0);
  return {
    passed: sum("passed"),
    failed: sum("failed"),
    notRun: sum("notRun"),
    cost: summary.cost,
    medianMs: summary.medianMs,
  };
}

/** Attempts with an outcome. An attempt that did not run is in neither side of a pass rate. */
export const ranOf = (t: Pick<Totals, "passed" | "failed">) => t.passed + t.failed;

/** Dollars. Amounts under a dollar keep three decimals, so a cheap run does not read as free. */
export function formatCost(dollars: number): string {
  if (dollars === 0) return "$0.00";
  if (dollars < 0.001) return "under $0.001";
  return `$${dollars.toFixed(dollars < 1 ? 3 : 2)}`;
}

/** A cap, as the user typed it: two decimals, and more only if they gave more. */
export function formatCap(dollars: number): string {
  return `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

export function formatSeconds(ms: number): string {
  return `${ms < 10_000 ? (ms / 1000).toFixed(1) : Math.round(ms / 1000)} s`;
}

/** A ratio to two significant figures: 1.3×, 12×, 0.042×. */
const times = (ratio: number) => `${Number(ratio.toPrecision(2))}×`;

function passes(firstModel: string, first: Totals, other: Totals): string {
  const diff = other.passed - first.passed;
  const counts = `(${other.passed} of ${ranOf(other)}, against ${first.passed} of ${ranOf(first)})`;
  if (diff === 0) return `As many attempts passed as on ${firstModel} ${counts}`;
  const n = Math.abs(diff);
  return `${n} ${diff > 0 ? "more" : "fewer"} ${n === 1 ? "attempt" : "attempts"} passed than on ${firstModel} ${counts}`;
}

function speed(first: Totals, other: Totals): string | null {
  if (first.medianMs === 0 || other.medianMs === 0) return null;
  const ratio = other.medianMs / first.medianMs;
  if (ratio > 0.95 && ratio < 1.05) return "about as fast";
  return ratio > 1 ? `${times(ratio)} slower` : `${times(1 / ratio)} faster`;
}

function cost(first: Totals, other: Totals): string {
  if (first.cost === 0) return `cost ${formatCost(other.cost)}, against ${formatCost(0)}`;
  return `${times(other.cost / first.cost)} the cost`;
}

/**
 * One factual line about a model against the first model of its run: attempts
 * passed, speed and cost. It states the difference and names no winner (PRD
 * "Scoring and results").
 */
export function compareLine(firstModel: string, first: Totals, other: Totals): string {
  return `${[passes(firstModel, first, other), speed(first, other), cost(first, other)].filter(Boolean).join("; ")}.`;
}
